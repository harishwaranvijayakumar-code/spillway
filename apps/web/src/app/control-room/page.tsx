import { Navbar } from "@/components/Navbar";
import { ControlRoom } from "@/components/ControlRoom";

export default function ControlRoomPage() {
    return (
        <div className="min-h-screen bg-black text-white">
            <Navbar />
            <main>
                <ControlRoom />
            </main>
        </div>
    );
}