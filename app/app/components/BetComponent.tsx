"use client";

import React, { useState } from 'react';
import { useSigner, ccc } from '@ckb-ccc/connector-react';
import { LOTTERY_SCRIPT, ALWAYS_SUCCESS_SCRIPT, CKB_JS_VM_SCRIPT, BET_CAPACITY } from '../utils/consts';

export default function BetComponent() {
  const signer = useSigner();
  const [betDirection, setBetDirection] = useState<number>(0); // 0: Small, 1: Big
  const [loading, setLoading] = useState(false);
  const [txHash, setTxHash] = useState('');
  const [error, setError] = useState('');

  const handleBet = async () => {
    if (!signer) return;
    setLoading(true);
    setError('');
    setTxHash('');
    try {
      // Get user's lock script hash
      const addressObj = await signer.getRecommendedAddressObj();
      const userLockHash = addressObj.script.hash();

      // Construct data: 1 byte direction + 32 bytes lock hash
      const dataBuf = new Uint8Array(33);
      dataBuf[0] = betDirection;
      const hashBytes = ccc.bytesFrom(userLockHash);
      dataBuf.set(hashBytes, 1);
      const outputData = ccc.hexFrom(dataBuf);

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

      // Construct transaction
      const tx = ccc.Transaction.from({
        outputs: [
          {
            lock: ALWAYS_SUCCESS_SCRIPT,
            type: typeScript,
            capacity: BET_CAPACITY,
          },
        ],
        outputsData: [outputData],
      });

      // Add required cell deps for the type script
      await tx.addCellDepInfos(signer.client, CKB_JS_VM_SCRIPT.cellDeps);
      await tx.addCellDepInfos(signer.client, LOTTERY_SCRIPT.cellDeps);

      // Complete transaction (add inputs/change)
      await tx.completeInputsByCapacity(signer);
      await tx.completeFeeBy(signer);

      // Sign and send
      const hash = await signer.sendTransaction(tx);
      setTxHash(hash);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      console.error(e);
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 p-8 w-full">
      <h2 className="text-3xl font-bold text-center neon-text-cyan uppercase tracking-widest">Place Your Bet</h2>

      <div className="flex flex-col gap-4">
        <label className="font-semibold text-gray-300 uppercase text-sm tracking-wider">Select Outcome</label>
        <div className="grid grid-cols-2 gap-6">
          <button
            onClick={() => setBetDirection(0)}
            className={`
              relative p-6 rounded-xl border-2 transition-all duration-300 flex flex-col items-center gap-2 group overflow-hidden
              ${betDirection === 0
                ? 'border-cyan-400 bg-cyan-900/20 shadow-[0_0_20px_rgba(34,211,238,0.3)]'
                : 'border-gray-700 hover:border-cyan-400/50 hover:bg-white/5'}
            `}
          >
            <div className={`text-4xl font-bold ${betDirection === 0 ? 'text-cyan-400' : 'text-gray-500 group-hover:text-cyan-400/70'}`}>SMALL</div>
            <div className="text-sm text-gray-400 font-mono">0 - 7</div>
            {betDirection === 0 && <div className="absolute inset-0 bg-cyan-400/5 animate-pulse"></div>}
          </button>

          <button
            onClick={() => setBetDirection(1)}
            className={`
              relative p-6 rounded-xl border-2 transition-all duration-300 flex flex-col items-center gap-2 group overflow-hidden
              ${betDirection === 1
                ? 'border-fuchsia-500 bg-fuchsia-900/20 shadow-[0_0_20px_rgba(217,70,239,0.3)]'
                : 'border-gray-700 hover:border-fuchsia-500/50 hover:bg-white/5'}
            `}
          >
            <div className={`text-4xl font-bold ${betDirection === 1 ? 'text-fuchsia-500' : 'text-gray-500 group-hover:text-fuchsia-500/70'}`}>BIG</div>
            <div className="text-sm text-gray-400 font-mono">8 - 15</div>
            {betDirection === 1 && <div className="absolute inset-0 bg-fuchsia-500/5 animate-pulse"></div>}
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2 bg-black/30 p-4 rounded-lg border border-gray-800">
        <span className="font-semibold text-gray-400 text-xs uppercase tracking-wider">Bet Amount</span>
        <span className="font-mono text-2xl text-white tracking-tight">1,000 <span className="text-cyan-400">CKB</span></span>
      </div>

      <button
        onClick={handleBet}
        disabled={!signer || loading}
        className={`
          w-full py-4 rounded-xl font-bold text-lg uppercase tracking-widest transition-all duration-300
          ${!signer || loading
            ? 'bg-gray-800 text-gray-500 cursor-not-allowed'
            : 'bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white shadow-[0_0_20px_rgba(6,182,212,0.5)] hover:shadow-[0_0_30px_rgba(6,182,212,0.7)] hover:scale-[1.02] active:scale-[0.98]'}
        `}
      >
        {loading ? (
          <span className="flex items-center justify-center gap-2">
            <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
            Processing...
          </span>
        ) : 'Place Bet'}
      </button>

      {error && (
        <div className="p-4 bg-red-900/20 border border-red-500/50 text-red-200 rounded-lg text-sm break-all animate-pulse">
          <span className="font-bold text-red-500">ERROR:</span> {error}
        </div>
      )}

      {txHash && (
        <div className="p-4 bg-green-900/20 border border-green-500/50 text-green-200 rounded-lg text-sm">
          <p className="font-bold text-green-400 mb-1">BET PLACED SUCCESSFULLY</p>
          <p className="break-all font-mono text-xs opacity-80">{txHash}</p>
        </div>
      )}
    </div>
  );
}
