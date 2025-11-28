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
        originalError: anyE?.data?.originalError ?? anyE?.originalError,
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
    <div className="flex flex-col gap-4 p-6 border rounded-lg shadow-sm bg-white dark:bg-zinc-900 w-full max-w-2xl">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold">Settle Bets</h2>
        <button
          onClick={scanBets}
          disabled={!signer || scanning}
          className="px-4 py-2 bg-indigo-600 text-white rounded hover:bg-indigo-700 disabled:bg-gray-400 transition-colors"
        >
          {scanning ? 'Scanning...' : 'Scan for Bets'}
        </button>
      </div>

      {status && <p className="text-sm text-gray-600 dark:text-gray-400">{status}</p>}

      {error && (
        <div className="p-3 bg-red-100 border border-red-200 text-red-700 rounded text-sm break-all">
          Error: {error}
        </div>
      )}

      {txHash && (
        <div className="p-3 bg-green-100 border border-green-200 text-green-700 rounded text-sm">
          <p className="font-bold">Settled Successfully!</p>
          <p className="break-all mt-1">Tx: {txHash}</p>
        </div>
      )}



      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
          <h3 className="font-semibold mb-2">My Winning Bets</h3>
          {myWinningBets.length === 0 ? (
            <p className="text-gray-500 italic">No winning bets found.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {myWinningBets.map((bet, idx) => (
                <div key={idx} className="p-3 border rounded flex justify-between items-center bg-green-50 dark:bg-green-900/20">
                  <div>
                    <div className="text-xs text-gray-500">Block: {bet.blockNumber.toString()}</div>
                    <div className="font-medium">Win: Small/Big</div>
                  </div>
                  <button
                    onClick={() => handleSettle(bet)}
                    disabled={loading || loserBets.length === 0}
                    className="px-3 py-1 bg-green-600 text-white text-sm rounded hover:bg-green-700 disabled:bg-gray-400"
                  >
                    Settle
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <h3 className="font-semibold mb-2">Available Loser Bets</h3>
          {loserBets.length === 0 ? (
            <p className="text-gray-500 italic">No loser bets found.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {loserBets.map((bet, idx) => (
                <div key={idx} className="p-3 border rounded bg-red-50 dark:bg-red-900/20">
                  <div className="text-xs text-gray-500">Block: {bet.blockNumber.toString()}</div>
                  <div className="font-medium">Result: Loss</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
