"use client"

import Image from "next/image";
import ConnectWallet from "@/components/ConnectWallet";
import BetComponent from "./components/BetComponent";
import SettleComponent from "./components/SettleComponent";

export default function Home() {

  return (
    <div className="min-h-screen p-8 pb-20 sm:p-20 font-[family-name:var(--font-geist-sans)] relative overflow-hidden">
      {/* Decorative Background Elements */}
      <div className="absolute top-0 left-0 w-full h-full overflow-hidden -z-10 pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-purple-900/30 rounded-full blur-[120px] animate-pulse-fast"></div>
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-cyan-900/30 rounded-full blur-[120px] animate-pulse-fast" style={{ animationDelay: '1s' }}></div>
      </div>

      <main className="flex flex-col gap-12 items-center max-w-6xl mx-auto z-10">
        <header className="w-full flex justify-between items-center glass-panel p-6 rounded-2xl neon-border-cyan">
          <div className="flex items-center gap-4">
            <h1 className="text-3xl font-bold neon-text-cyan tracking-wider uppercase italic">Cyber Lottery</h1>
          </div>
          <div className="flex gap-4 items-center">
            <ConnectWallet></ConnectWallet>
            <a
              className="rounded-full border border-solid border-white/20 transition-all flex items-center justify-center hover:bg-white/10 hover:border-cyan-400 text-sm sm:text-base h-10 sm:h-12 px-4 sm:px-5 neon-box-shadow hover:scale-105"
              href="https://docs.ckbccc.com/"
              target="_blank"
              rel="noopener noreferrer"
            >
              Docs
            </a>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 w-full">
          <div className="flex flex-col gap-6">
            <div className="glass-panel p-1 rounded-2xl neon-box-shadow">
              <BetComponent />
            </div>
          </div>
          <div className="flex flex-col gap-6">
            <div className="glass-panel p-1 rounded-2xl neon-box-shadow">
              <SettleComponent />
            </div>
          </div>
        </div>
      </main>

      <footer className="mt-20 flex gap-6 flex-wrap items-center justify-center text-gray-400">
        <a
          className="flex items-center gap-2 hover:text-cyan-400 transition-colors"
          href="https://github.com/ckb-devrel/ccc"
          target="_blank"
          rel="noopener noreferrer"
        >
          <Image
            aria-hidden
            src="/github.svg"
            alt="github icon"
            width={16}
            height={16}
            className="opacity-70"
          />
          GitHub
        </a>
        <a
          className="flex items-center gap-2 hover:text-cyan-400 transition-colors"
          href="https://app.ckbccc.com"
          target="_blank"
          rel="noopener noreferrer"
        >
          <Image
            aria-hidden
            src="/window.svg"
            alt="Window icon"
            width={16}
            height={16}
            className="opacity-70"
          />
          Examples
        </a>
        <a
          className="flex items-center gap-2 hover:text-cyan-400 transition-colors"
          href="https://x.com/CKBDevrel"
          target="_blank"
          rel="noopener noreferrer"
        >
          <Image
            aria-hidden
            src="/x-logo.svg"
            alt="x icon"
            width={16}
            height={16}
            className="opacity-70"
          />
          Follow us →
        </a>
      </footer>
    </div>
  );
}
