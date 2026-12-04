import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
    subsets: ["latin"],
    variable: "--font-sans",
    display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
    subsets: ["latin"],
    variable: "--font-mono",
    display: "swap",
});

export const metadata: Metadata = {
    title: "Spillway — Traffic under control.",
    description:
        "Adaptive API traffic shield with priority-based load shedding, atomic Redis Lua metering, and AIMD concurrency control.",
};

export default function RootLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} dark`}>
            <body className="min-h-screen bg-black font-sans text-white antialiased selection:bg-violet-500/30">
                {children}
            </body>
        </html>
    );
}