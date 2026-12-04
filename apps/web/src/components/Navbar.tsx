import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

export function Navbar() {
    return (
        <header className="sticky top-0 z-50 border-b border-white/[0.08] bg-black/85 backdrop-blur-xl">
            <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
                <div className="flex items-center gap-8">
                    <Link href="/" className="flex items-center gap-2.5">
                        <span className="spectrum-gradient flex h-7 w-7 items-center justify-center rounded-lg text-sm font-black text-black shadow-sm">
                            S
                        </span>
                        <span className="text-lg font-bold tracking-tight text-white">
                            Spillway
                        </span>
                    </Link>

                    <nav className="hidden items-center gap-6 text-sm font-medium text-zinc-400 md:flex">
                        <Link href="/#platform" className="transition hover:text-white">
                            Platform
                        </Link>
                        <Link href="/#how-it-works" className="transition hover:text-white">
                            How it works
                        </Link>
                        <Link href="/#aimd-engine" className="transition hover:text-white">
                            AIMD Engine
                        </Link>
                        <Link href="/#invariants" className="transition hover:text-white">
                            Boundaries
                        </Link>
                    </nav>
                </div>

                <div className="flex items-center gap-4">
                    <Link
                        href="/control-room"
                        className="hidden text-sm font-medium text-zinc-300 transition hover:text-white sm:inline-block"
                    >
                        Telemetry
                    </Link>
                    <Link
                        href="/control-room"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-black transition hover:bg-zinc-200"
                    >
                        Control Room
                        <ArrowUpRight className="h-4 w-4" />
                    </Link>
                </div>
            </div>
        </header>
    );
}