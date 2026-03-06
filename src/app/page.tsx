import { createClient } from '@/utils/supabase/server';
import { LCATable } from '@/components/LCATable';
import { OPTClock } from '@/components/OPTClock';
import { WageBenchmarker } from '@/components/WageBenchmarker';
import { OutreachCRM } from '@/components/OutreachCRM';
import { Radar } from 'lucide-react';

export default async function Home() {
    const supabase = await createClient();

    // Get active session (optional - only used to show admin email in header)
    const { data: { session } } = await supabase.auth.getSession();

    return (
        <main className="min-h-screen bg-[#030712] text-neutral-100 relative overflow-hidden selection:bg-indigo-500/30">
            {/* Background Effects */}
            <div className="absolute inset-0 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-[0.15] brightness-100 contrast-150 pointer-events-none fixed"></div>
            <div className="absolute top-0 inset-x-0 h-[500px] bg-gradient-to-b from-indigo-900/20 to-transparent pointer-events-none fixed"></div>

            <div className="max-w-7xl mx-auto p-6 md:p-10 relative z-10 space-y-8">

                {/* Header */}
                <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-white/10 pb-6">
                    <div className="flex items-center gap-4">
                        <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-blue-600 flex items-center justify-center shadow-lg shadow-indigo-500/20 border border-white/10">
                            <Radar className="w-6 h-6 text-white" />
                        </div>
                        <div>
                            <h1 className="text-2xl md:text-3xl font-semibold tracking-tight text-white mb-1">H-1B Job Finder <span className="text-indigo-400">&</span> Direct Outreach</h1>
                            <div className="flex items-center gap-2">
                                <span className="relative flex h-2 w-2">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                                </span>
                                <p className="text-xs text-neutral-400">
                                    {session?.user?.email ? `Admin • ${session.user.email}` : 'Real LCA data • DOL-verified contacts • No ATS'}
                                </p>
                            </div>
                        </div>
                    </div>

                    {session?.user && (
                        <form action={async () => {
                            'use server';
                            const supabase = await createClient();
                            await supabase.auth.signOut();
                        }}>
                            <button type="submit" className="px-4 py-2 rounded-xl text-sm font-medium text-neutral-400 hover:bg-white/5 hover:text-white transition-all border border-transparent hover:border-white/10">
                                Sign Out
                            </button>
                        </form>
                    )}
                </header>

                {/* Widgets Grid */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <OPTClock />
                    <WageBenchmarker />
                </div>

                <div className="h-[600px] mt-8 relative z-10 w-full mb-8">
                    <LCATable />
                </div>

            </div>

            <OutreachCRM />
        </main>
    );
}
