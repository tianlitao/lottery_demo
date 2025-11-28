# 如何在 CKB 上开发一个 MVP 项目 (OffCKB + create-ccc-app)

本教程将指导你使用 [OffCKB](https://github.com/ckb-devrel/offckb)、[create-ccc-app](https://github.com/CKBFansDAO/create-ccc-app) 快速启动并在 Nervos CKB 上开发你的第一个 MVP (Minimum Viable Product)
DApp：合约使用 OffCKB 开发与部署，前端使用 [create-ccc-app](https://github.com/CKBFansDAO/create-ccc-app) 脚手架（Next.js 或 Create React App），基于 `@ckb-ccc` SDK 与 CKB 交互。


## 目录

- 前置要求
- 第一步：安装 OffCKB CLI
- 第二步：启动本地开发网络 (Devnet)
- 第三步：创建合约项目
- 第四步：项目结构概览（合约）
- 第五步：构建与部署（合约）
- 第六步：创建前端模版（create-ccc-app）
- 实战：开发一个哈希彩票合约
- 重新构建与部署（合约）
- 前端调用合约测试
- 常见问题
- 小贴士

## 前置要求

在开始之前，请确保你的开发环境满足以下要求：

- **Node.js**: 版本需 >= v20.0.0 (推荐使用最新的 LTS 版本)
- **包管理器**: npm 或 pnpm

## 第一步：安装 OffCKB CLI

首先，全局安装 OffCKB 的命令行工具：

```bash
npm install -g @offckb/cli
# 或者使用 pnpm
# pnpm install -g @offckb/cli
```

安装完成后验证：

```bash
offckb --version
```

## 第二步：启动本地开发网络 (Devnet)

在开发智能合约之前，我们需要一个本地的区块链环境。OffCKB 允许你通过一行命令启动它：

```bash
offckb node
```

**说明**：
- RPC 服务运行在 `http://127.0.0.1:8114`。
- 代理 RPC 服务运行在 `http://127.0.0.1:28114`（用于调试，会自动记录失败的交易）。
- 请保持这个终端窗口开启，或者在后台运行它。

### 查看区块浏览器

如果你想直观地查看本地链的状态，可以使用 CKB Explorer：
1. 访问 [CKB Explorer (Testnet)](https://testnet.explorer.nervos.org/)。
2. 点击右上角设置按钮。
3. 点击 `Add Node`。
4. 在 RPC URL 中填入 `http://127.0.0.1:8114`。
5. 保存并切换到该节点，即可查看本地 Devnet 的区块和交易信息。

## 第三步：创建合约项目

新开一个终端窗口，使用 `create` 命令生成一个基于 JavaScript/TypeScript 的智能合约项目模版：

```bash
offckb create lottery_contract -c lottery
```

进入项目目录：

```bash
cd lottery_contract
```

## 第四步：项目结构概览（合约）

你当前的项目是一个纯 JavaScript/TypeScript 智能合约项目（无前端模版），结构如下：

- `contracts/lottery/src/`: 智能合约源代码（TypeScript）。
- `scripts/`: 构建 (`build-all.js`)、部署 (`deploy.js`) 等脚本。
- `tests/`: 合约的单元测试和集成测试。
- `deployment/`: 部署后的合约信息。

对于 MVP 来说，你主要关注 `contracts/lottery/src/index.ts` 下的合约逻辑。

## 第五步：构建与部署（合约）

1) 构建合约

```bash
npm run build
```

这会调用 `scripts/build-all.js` 编译你的 TypeScript 合约代码。

构建成功后，输出文件位于 `dist/` 目录下：
- `dist/lottery.js`: 打包后的 JavaScript 文件。
- `dist/lottery.bc`: 编译后的 CKB-VM 字节码（Bytecode），这是实际部署到链上的文件。

2) 部署合约

```bash
# 确保你的 offckb node 正在运行
npm run deploy
```

该命令会自动：
1. 编译合约（如果尚未编译）。
2. 将合约部署到本地 Devnet。
3. 更新 `deployment/` 目录下的部署信息。

## 第六步：创建前端模版（create-ccc-app）

使用 `create-ccc-app` 快速生成基于 `@ckb-ccc` SDK 的前端模版。你可以选择 Next.js 14 或 Create React App，支持 TypeScript/JavaScript。


```bash
npx create-ccc-app@latest
```
进入并启动前端（以 npm 为例）：

```bash
cd app
npm install
npm run dev
```

## 实战：开发一个哈希彩票合约

这个时候可以用我们习惯的cursor\winsurf\trae等AI开发工具，让它直接帮我们实现一个哈希彩票的合约作为例子，基本需求如下：

- 只使用一个类型脚本 `lottery` 完成下注与结算。为了方便下注默认限制1000CKB。
- 参与cell数据只需要传下注方向，和下注人lock，合约通过当前cell的block+1，获取下一个block的hash，判断最后一位是否为0..7，是则中奖，否则未中奖。
- 如果中奖，领取的奖励为下注的cell+1个输家的cell
- 如果未中奖，这个cell可以被其它中奖的用户直接消费。
- 中奖用户主动发起结算，直接吸收未中奖用户的 cell；未中奖用户无需参与且不阻塞结算。

- 结算依据下注上链后的下一个区块哈希的最后一位（`0..7` 为小，`8..f` 为大）。
- 为了方便实现，使用 always_success 脚本作为锁脚本。

等待工具生成的合约代码，然后审核代码逻辑，确认没有问题后，再继续后面的步骤。（如发现问题，需要多次和AI工具交互提问，直到符合我们的预期逻辑）
### 重新构建与部署（合约）

```bash
# 重新构建
npm run build

# Devnet 重新部署
npm run deploy

# 测试网部署
npm run deploy -- --network testnet --privkey 0xxxxxxx
```

说明：
- 为了方便手续测试，可以直接部署到测试网。
- OffCKB 默认账户在测试网余额可能不足，可使用 Utxo Global 创建钱包并导出私钥。
- 测试网 CKB 可通过水龙头 https://faucet.nervos.org/ 获取。
- 部署结果会更新到 `deployment/script.json`。

### 前端调用合约测试
- 直接告诉AI工具
```
我们需要实现一个哈希彩票合约的前端页面，使用已生成的 `app` 前端项目，实现包括下注、结算的功能。
合约信息位于 `deployment/script.json`，先分析现有功能，再在前
端实现对应页面。
```
若出现合约报错，反馈给 AI，根据报错迭代修改合约或者前端代码；修改后重新部署。
- 将最新部署结果同步到前端页面进行验证。
- 打开浏览器，访问 `http://localhost:3000`，你会看到一个简单的哈希彩票合约测试页面。
- 测试页面提供了下注、结算和查询中奖结果的功能。
- 你可以在测试页面中输入下注方向、下注金额和查询地址，来测试合约的功能。

常见问题：
always_success 脚本的问题：可以直接用以下代码，或者自行部署也可以
```ts
export const ALWAYS_SUCCESS_SCRIPT = {
  codeHash: "0xd483925160e4232b2cb29f012e8380b7b612d71cf4e79991476b6bcf610735f6",
  hashType: "data1" as const,
  args: "0x",
  cellDeps: [
    {
      cellDep: {
        outPoint: {
          txHash: "0xf754a81b5768f5443f1388570b43a06e3215581b72b1ca87c51c3c5400cd6da9",
          index: 0,
        },
        depType: "code" as const,
      },
    },
  ],
};
```
