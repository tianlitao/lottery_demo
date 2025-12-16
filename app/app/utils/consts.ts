
export const LOTTERY_SCRIPT = {
  codeHash: "0xf11aece51dc1380070c35d1ae8e5df51da86023a37d505227e02d49baedc65c9",
  hashType: "data1" as const,
  args: "0x",
  cellDeps: [
    {
      cellDep: {
        outPoint: {
          txHash: "0xfc213ba18a98ea77ead11bc967d150271bccf12c2979a7c48d865af6fa268033",
          index: 0,
        },
        depType: "code" as const,
      },
    },
  ],
};

// ckb-js-vm (Testnet)
export const CKB_JS_VM_SCRIPT = {
  codeHash: "0x3e9b6bead927bef62fcb56f0c79f4fbd1b739f32dd222beac10d346f2918bed7",
  hashType: "type" as const,
  args: "0x",
  cellDeps: [
    {
      cellDep: {
        outPoint: {
          txHash: "0x756fdaf0d1ba1d2e03dc13c71c967b24021bc054893a766ccee6879c468892d2",
          index: 0,
        },
        depType: "code" as const,
      },
    },
  ],
};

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

export const BET_CAPACITY = 1000n * 100_000_000n;
