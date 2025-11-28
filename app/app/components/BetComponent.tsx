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
    <div className="flex flex-col gap-4 p-6 border rounded-lg shadow-sm bg-white dark:bg-zinc-900 w-full max-w-md">
      <h2 className="text-2xl font-bold">Place Your Bet</h2>

      <div className="flex flex-col gap-2">
        <label className="font-semibold">Bet Direction</label>
        <div className="flex gap-4">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              name="bet"
              value={0}
              checked={betDirection === 0}
              onChange={() => setBetDirection(0)}
              className="w-4 h-4"
            />
            <span>Small (0-7)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="radio"
              name="bet"
              value={1}
              checked={betDirection === 1}
              onChange={() => setBetDirection(1)}
              className="w-4 h-4"
            />
            <span>Big (8-15)</span>
          </label>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="font-semibold">Amount</span>
        <span className="font-mono text-lg">{BET_CAPACITY.toString()} Shannons (1000 CKB)</span>
      </div>

      <button
        onClick={handleBet}
        disabled={!signer || loading}
        className="px-4 py-2 bg-cyan-600 text-white rounded hover:bg-cyan-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
      >
        {loading ? 'Placing Bet...' : 'Place Bet'}
      </button>

      {error && (
        <div className="p-3 bg-red-100 border border-red-200 text-red-700 rounded text-sm break-all">
          Error: {error}
        </div>
      )}

      {txHash && (
        <div className="p-3 bg-green-100 border border-green-200 text-green-700 rounded text-sm">
          <p className="font-bold">Bet Placed Successfully!</p>
          <p className="break-all mt-1">Tx: {txHash}</p>
        </div>
      )}
    </div>
  );
}
