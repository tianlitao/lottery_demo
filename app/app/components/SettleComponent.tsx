"use client";

import React, { useState } from 'react';
import { useSigner, ccc } from '@ckb-ccc/connector-react';
import { LOTTERY_SCRIPT, ALWAYS_SUCCESS_SCRIPT, CKB_JS_VM_SCRIPT } from '../utils/consts';

interface BetCell {
  cell: ccc.Cell;
  isWin: boolean;
  betDirection: number; // 0 or 1
  blockNumber: bigint;
  blockHash?: string;
  targetBlockNumber: bigint;
  targetBlockHash?: string;
  isMine: boolean;
}

export default function SettleComponent() {
  const signer = useSigner();
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [myWinningBets, setMyWinningBets] = useState<BetCell[]>([]);
  const [loserBets, setLoserBets] = useState<BetCell[]>([]);
  const [status, setStatus] = useState('');
  const [txHash, setTxHash] = useState('');
  const [error, setError] = useState('');

  const scanBets = async () => {
    if (!signer) return;
    setScanning(true);
    setStatus('Scanning for bets...');
    setError('');
    setMyWinningBets([]);
    setLoserBets([]);

    try {
      const client = signer.client;
      const myAddressObj = await signer.getRecommendedAddressObj();
      const myLockHash = myAddressObj.script.hash();

      // Build JS VM args for our bytecode (lottery.bc)
      const jsvmArgs = ccc.hexFrom(
        ccc.bytesConcat(
          ccc.bytesFrom("0x0000"),
          ccc.bytesFrom(LOTTERY_SCRIPT.codeHash),
          ccc.hashTypeToBytes(LOTTERY_SCRIPT.hashType),
          new Uint8Array(32),
        )
      );

      const typeScript = { ...CKB_JS_VM_SCRIPT, args: jsvmArgs };

      // Find all cells with JSVM type script and args
      const collectedCells: ccc.Cell[] = [];
      const cellIter = client.findCells({
        script: typeScript,
        scriptType: 'type',
        scriptSearchMode: 'exact',
        withData: true,
      });

      for await (const cell of cellIter) {
        collectedCells.push(cell);
      }

      const processedBets: BetCell[] = [];

      for (const cell of collectedCells) {
        if (!cell.outPoint) continue;
        if (!cell.outputData) continue;

        const dataBytes = ccc.bytesFrom(cell.outputData);
        if (dataBytes.length < 33) continue;

        const betDirection = dataBytes[0] & 0x01;
        const bettorLockHash = ccc.hexFrom(dataBytes.slice(1, 33));

        // Fetch transaction to get block info
        const txResponse = await client.getTransaction(cell.outPoint.txHash);
        if (!txResponse || !txResponse.blockHash) continue;

        const blockHeader = await client.getHeaderByHash(txResponse.blockHash);
        if (!blockHeader) continue;

        const blockNumber = blockHeader.number;
        const targetBlockNumber = blockNumber + 1n;

        // Check if target block exists
        let targetHeader;
        try {
          targetHeader = await client.getHeaderByNumber(targetBlockNumber);
        } catch {
          continue;
        }

        if (!targetHeader) continue;

        const targetBlockHash = targetHeader.hash;
        const lastNibble = parseInt(targetBlockHash.slice(-1), 16);
        const winSmall = lastNibble <= 7;
        const isWin = (betDirection === 0 && winSmall) || (betDirection === 1 && !winSmall);

        // Check if it's my bet (bettorLockHash matches myLockHash)
        // Wait, the bettorLockHash in data is the one who gets paid.
        // The cell lock script is ALWAYS_SUCCESS, so anyone can unlock it.
        // But we want to identify "My Winning Bets" where I am the beneficiary.
        const isMine = bettorLockHash === myLockHash;

        processedBets.push({
          cell,
          isWin,
          betDirection,
          blockNumber,
          blockHash: blockHeader.hash,
          targetBlockNumber,
          targetBlockHash,
          isMine
        });
      }

      const myWins = processedBets.filter(b => b.isWin && b.isMine);
      const losers = processedBets.filter(b => !b.isWin);

      setMyWinningBets(myWins);
      setLoserBets(losers);
      setStatus(`Found ${myWins.length} winning bets and ${losers.length} loser bets.`);

    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      console.error(e);
      setError(message);
    } finally {
      setScanning(false);
    }
  };

  const handleSettle = async (winningBet: BetCell) => {
    if (!signer) return;
    if (loserBets.length === 0) {
      setError('No loser bets available to settle.');
      return;
    }

    setLoading(true);
    setStatus('Settling...');
    setError('');
    setTxHash('');

    try {
      const loserBet = loserBets[0]; // Pick the first loser
      const client = signer.client;

      // Prepare inputs
      const inputs = [
        ccc.CellInput.from({
          previousOutput: winningBet.cell.outPoint!,
        }),
        ccc.CellInput.from({
          previousOutput: loserBet.cell.outPoint!,
        }),
      ];

      // Prepare outputs
      // Winner takes all: capacity of winner + capacity of loser, minus fee from inputs
      const totalCapacity = winningBet.cell.cellOutput.capacity + loserBet.cell.cellOutput.capacity;
      const feeFromInputs = 1_000_000n;
      if (totalCapacity <= feeFromInputs) {
        throw new Error('Insufficient capacity to cover fee from inputs');
      }
      const myAddressObj = await signer.getRecommendedAddressObj();

      const outputs = [
        {
          lock: myAddressObj.script,
          capacity: totalCapacity - feeFromInputs,
        },
      ];

      // Prepare header deps
      // Include input block headers (for script to read input height) and target block headers (+1)
      const headerDeps: string[] = [];

      if (winningBet.blockHash) headerDeps.push(winningBet.blockHash);
      if (loserBet.blockHash) headerDeps.push(loserBet.blockHash);

      const winnerHeader = await client.getHeaderByNumber(winningBet.targetBlockNumber);
      const loserHeader = await client.getHeaderByNumber(loserBet.targetBlockNumber);
      if (winnerHeader) headerDeps.push(winnerHeader.hash);
      if (loserHeader && loserHeader.hash !== winnerHeader?.hash) {
        headerDeps.push(loserHeader.hash);
      }

      const tx = ccc.Transaction.from({
        inputs,
        outputs,
        headerDeps,
      });

      await tx.addCellDepInfos(client, CKB_JS_VM_SCRIPT.cellDeps);
      await tx.addCellDepInfos(client, LOTTERY_SCRIPT.cellDeps);
      await tx.addCellDepInfos(client, ALWAYS_SUCCESS_SCRIPT.cellDeps);



      const sentHash = await client.sendTransaction(tx, 'passthrough', { maxFeeRate: 0 });
      setTxHash(sentHash);
      setStatus('Transaction sent');

      // Refresh
      // remove used bets from list locally to avoid double spend attempts immediately
      setMyWinningBets(prev => prev.filter(b => b !== winningBet));
      setLoserBets(prev => prev.filter(b => b !== loserBet));

    } catch (e: unknown) {
      const anyE = e as {
        name?: string;
        code?: unknown;
        message?: string;
        data?: unknown;
        originalError?: unknown;
      };
      const info = {
        name: anyE?.name,
        code: anyE?.code,
        message: anyE?.message,
        data: anyE?.data,
        originalError: (anyE?.data as { originalError?: unknown })?.originalError ?? (anyE as { originalError?: unknown })?.originalError,
      };
      console.error(anyE);
      setError(
        JSON.stringify(
          info,
          (_k, v) => (typeof v === 'bigint' ? v.toString() : v),
          2,
        ),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 p-8 w-full">
      <div className="flex justify-between items-center border-b border-gray-800 pb-4">
        <h2 className="text-3xl font-bold neon-text-magenta uppercase tracking-widest">Settle Bets</h2>
        <button
          onClick={scanBets}
          disabled={!signer || scanning}
          className={`
            px-6 py-2 rounded-full font-bold text-sm uppercase tracking-wider transition-all
            ${scanning
              ? 'bg-gray-800 text-gray-500 cursor-not-allowed'
              : 'bg-purple-600 text-white hover:bg-purple-500 hover:shadow-[0_0_15px_rgba(147,51,234,0.5)]'}
          `}
        >
          {scanning ? 'Scanning...' : 'Scan Network'}
        </button>
      </div>

      {status && <p className="text-sm text-cyan-400/80 font-mono animate-pulse">{status}</p>}

      {error && (
        <div className="p-4 bg-red-900/20 border border-red-500/50 text-red-200 rounded-lg text-sm break-all">
          <span className="font-bold text-red-500">ERROR:</span> {error}
        </div>
      )}

      {txHash && (
        <div className="p-4 bg-green-900/20 border border-green-500/50 text-green-200 rounded-lg text-sm">
          <p className="font-bold text-green-400 mb-1">SETTLEMENT SUCCESSFUL</p>
          <p className="break-all font-mono text-xs opacity-80">{txHash}</p>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="flex flex-col gap-4">
          <h3 className="font-semibold text-gray-300 uppercase text-xs tracking-wider flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-green-500 shadow-[0_0_10px_#22c55e]"></span>
            My Winning Bets
          </h3>
          {myWinningBets.length === 0 ? (
            <div className="p-8 border border-dashed border-gray-800 rounded-xl text-center text-gray-600 italic text-sm">
              No winning bets found yet.
            </div>
          ) : (
            <div className="flex flex-col gap-3 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
              {myWinningBets.map((bet, idx) => (
                <div key={idx} className="p-4 border border-green-500/30 bg-green-900/10 rounded-xl flex justify-between items-center hover:bg-green-900/20 transition-colors group">
                  <div>
                    <div className="text-xs text-green-400/70 font-mono mb-1">Block #{bet.blockNumber.toString()}</div>
                    <div className="font-bold text-white">
                      {bet.betDirection === 0 ? 'SMALL' : 'BIG'}
                      <span className="text-green-400 ml-2">WIN</span>
                    </div>
                  </div>
                  <button
                    onClick={() => handleSettle(bet)}
                    disabled={loading || loserBets.length === 0}
                    className="px-4 py-2 bg-green-600 text-white text-xs font-bold uppercase rounded hover:bg-green-500 disabled:bg-gray-700 disabled:text-gray-500 transition-all shadow-[0_0_10px_rgba(22,163,74,0.3)] hover:shadow-[0_0_15px_rgba(22,163,74,0.5)]"
                  >
                    Collect
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <h3 className="font-semibold text-gray-300 uppercase text-xs tracking-wider flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-red-500 shadow-[0_0_10px_#ef4444]"></span>
            Available Loser Bets
          </h3>
          {loserBets.length === 0 ? (
            <div className="p-8 border border-dashed border-gray-800 rounded-xl text-center text-gray-600 italic text-sm">
              No loser bets found yet.
            </div>
          ) : (
            <div className="flex flex-col gap-3 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
              {loserBets.map((bet, idx) => (
                <div key={idx} className="p-4 border border-red-500/30 bg-red-900/10 rounded-xl hover:bg-red-900/20 transition-colors">
                  <div className="text-xs text-red-400/70 font-mono mb-1">Block #{bet.blockNumber.toString()}</div>
                  <div className="font-bold text-gray-400">
                    Result: <span className="text-red-500">LOSS</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
