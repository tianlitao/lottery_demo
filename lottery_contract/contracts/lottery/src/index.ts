import * as bindings from '@ckb-js-std/bindings';
import { HighLevel, log, hashCkb, bytesEq } from '@ckb-js-std/core';

const ERROR_DATA_INVALID = 101;
const ERROR_TARGET_HEADER_NOT_FOUND = 103;
const ERROR_INPUT_CAPACITY_INVALID = 104;
const ERROR_COUNTS_MISMATCH = 105;
const ERROR_WINNER_COUNT_INVALID = 106;
const ERROR_OUTPUT_SINGLE_REQUIRED = 107;
const ERROR_PAYOUT_LOCK_MISMATCH = 108;
const ERROR_INPUT_HEADER_NOT_FOUND = 109;
const ERROR_RUNTIME_EXCEPTION = 199;

const DEFAULT_BET_CAPACITY = 1000n * 100_000_000n;

/**
 * 解析下注方向
 * 从参与 Cell 的数据区读取第一个字节：0 表示“小”，1 表示“大”。
 * @param dataBuf 原始二进制数据
 * @returns 下注方向（0=小，1=大）
 */
function readBetFromData(dataBuf: ArrayBuffer): number {
  const data = new Uint8Array(dataBuf);
  return data[0] & 0x01;
}

/**
 * 解析下注人的锁哈希
 * 数据格式：第 0 字节为下注方向，后续 32 字节为锁哈希
 * @param dataBuf 原始二进制数据
 * @returns 下注人锁哈希（32 字节）
 */
function readLockHashFromData(dataBuf: ArrayBuffer): ArrayBuffer {
  const data = new Uint8Array(dataBuf);
  if (data.length < 33) {
    throw new Error('data length not enough for lock hash');
  }
  return data.slice(1, 33).buffer;
}

/**
 * 计算区块头哈希的最后半字节（0..f）
 * 使用 CKB 的 blake2b 规则计算 header 的哈希，并取最低有效字节的低 4 位。
 * @param header 区块头对象
 * @returns 最后半字节（0..15）
 */
function lastNibbleFromHeader(header: any): number {
  const h = new Uint8Array(hashCkb(header.toBytes()));
  return h[31] & 0x0f;
}

/**
 * 判断“小/大”是否中奖
 * @param lastNibble 区块哈希最后半字节
 * @param bet 下注方向（0=小，1=大）
 * @returns 是否中奖
 */
function isWinner(lastNibble: number, bet: number): boolean {
  const winSmall = lastNibble <= 7;
  return (bet === 0 && winSmall) || (bet === 1 && !winSmall);
}

/**
 * 在 header_deps 中查找指定高度的区块头
 * @param targetNumber 目标区块高度（下注所在区块高度 + 1）
 * @returns 找到的区块头
 */
function findHeaderByNumberInDeps(targetNumber: bigint): any {
  let j = 0;
  while (true) {
    try {
      const h = HighLevel.loadHeader(j, HighLevel.SOURCE_HEADER_DEP);
      const num = BigInt(h.rawHeader.number as any);
      if (num === targetNumber) return h;
      j += 1;
    } catch (err: any) {
      if (err.errorCode === HighLevel.INDEX_OUT_OF_BOUND) {
        return null;
      }
      throw err;
    }
  }
}

/**
 * 合约入口：lottery 类型脚本的下注与结算
 * - 仅依赖一个类型脚本完成下注与结算
 * - 对每个参与的组输入，从其所在区块高度 + 1 的区块头进行结算（header_deps 提供）
 * - 锁脚本为 always_success，未中奖用户无需参与签名
 * 返回 0 表示验证通过；返回特定错误码表示失败
 */
function main(): number {
  log.setLevel(log.LogLevel.Debug);
  const currentScript = HighLevel.loadScript();
  log.debug(`lottery script loaded: ${JSON.stringify(currentScript)}`);
  log.debug('lottery version v2025-11-28');

  let i = 0;
  let totalInputs = 0n;
  let totalWinnersInputs = 0n;
  let winnersCount = 0n;
  let losersCount = 0n;
  const winnerLockHashes: Array<ArrayBuffer> = [];
  while (true) {
    try {
      const dataBuf = HighLevel.loadCellData(i, HighLevel.SOURCE_GROUP_INPUT);
      if (new Uint8Array(dataBuf).length < 1) {
        log.debug('cell data too short');
        return ERROR_DATA_INVALID;
      }

      const bet = readBetFromData(dataBuf);
      let bettorLockHash: ArrayBuffer;
      try {
        bettorLockHash = readLockHashFromData(dataBuf);
      } catch (e: any) {
        log.debug('bettor lock hash missing or invalid');
        return ERROR_DATA_INVALID;
      }

      const inputCapacity = HighLevel.loadCellCapacity(i, HighLevel.SOURCE_GROUP_INPUT);
      if (inputCapacity !== DEFAULT_BET_CAPACITY) {
        log.debug(`invalid input capacity: ${inputCapacity} expected ${DEFAULT_BET_CAPACITY}`);
        return ERROR_INPUT_CAPACITY_INVALID;
      }
      totalInputs += inputCapacity;

      let inputHeader: any;
      try {
        inputHeader = HighLevel.loadHeader(i, HighLevel.SOURCE_GROUP_INPUT);
      } catch (err: any) {
        log.debug(`input header load failed index=${i} code=${err?.errorCode}`);
        return ERROR_INPUT_HEADER_NOT_FOUND;
      }
      const inputHeight = BigInt(inputHeader.rawHeader.number as any);
      const targetHeight = inputHeight + 1n;
      const targetHeader = findHeaderByNumberInDeps(targetHeight);
      if (!targetHeader) {
        log.debug('target header not found in header_deps');
        return ERROR_TARGET_HEADER_NOT_FOUND;
      }
      const lastNibble = lastNibbleFromHeader(targetHeader);
      const winner = isWinner(lastNibble, bet);
      log.debug(`group input ${i} bet=${bet} winner=${winner}`);

      if (winner) {
        totalWinnersInputs += inputCapacity;
        winnersCount += 1n;
        winnerLockHashes.push(bettorLockHash);
      } else {
        losersCount += 1n;
      }

      i += 1;
    } catch (err: any) {
      if (err.errorCode === HighLevel.INDEX_OUT_OF_BOUND) {
        break;
      }
      throw err;
    }
  }

  if (winnersCount === 0n && losersCount === 0n) {
    return 0;
  }

  if (losersCount !== winnersCount) {
    log.debug(`mismatch winner/loser count: winners=${winnersCount} losers=${losersCount}`);
    return ERROR_COUNTS_MISMATCH;
  }

  if (winnersCount !== 1n || losersCount !== 1n) {
    log.debug(`invalid counts for settlement: winners=${winnersCount} losers=${losersCount}`);
    return ERROR_WINNER_COUNT_INVALID;
  }

  let payoutLock0: ArrayBuffer | null = null;
  try {
    payoutLock0 = HighLevel.loadCellLockHash(0, HighLevel.SOURCE_OUTPUT);
  } catch (err: any) {
    log.debug('missing payout output at index 0');
    return ERROR_OUTPUT_SINGLE_REQUIRED;
  }

  try {
    HighLevel.loadCellLockHash(1, HighLevel.SOURCE_OUTPUT);
    log.debug('more than one output detected');
    return ERROR_OUTPUT_SINGLE_REQUIRED;
  } catch (err: any) {
    if (err.errorCode !== HighLevel.INDEX_OUT_OF_BOUND) throw err;
  }

  if (!bytesEq(payoutLock0 as ArrayBuffer, winnerLockHashes[0])) {
    log.debug('payout lock hash mismatch with winner lock hash');
    return ERROR_PAYOUT_LOCK_MISMATCH;
  }

  const outputsLockHashes: Array<ArrayBuffer> = [];
  let outIndex = 0;
  while (true) {
    try {
      const lockHash = HighLevel.loadCellLockHash(outIndex, HighLevel.SOURCE_OUTPUT);
      outputsLockHashes.push(lockHash);
      outIndex += 1;
    } catch (err: any) {
      if (err.errorCode === HighLevel.INDEX_OUT_OF_BOUND) {
        break;
      }
      throw err;
    }
  }

  const usedOutputs = new Array(outputsLockHashes.length).fill(false);
  for (let k = 0; k < winnerLockHashes.length; k++) {
    let matched = false;
    for (let m = 0; m < outputsLockHashes.length; m++) {
      if (usedOutputs[m]) continue;
      if (bytesEq(outputsLockHashes[m], winnerLockHashes[k])) {
        usedOutputs[m] = true;
        matched = true;
        break;
      }
    }
    if (!matched) {
      log.debug('missing payout output for winner lock hash');
      return ERROR_DATA_INVALID;
    }
  }

  return 0;
}

try {
  const code = main();
  bindings.exit(code);
} catch (err: any) {
  log.debug(`runtime exception: ${String(err)} code=${err?.errorCode}`);
  bindings.exit(ERROR_RUNTIME_EXCEPTION);
}
