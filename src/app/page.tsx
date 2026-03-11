import { createClient } from '@/utils/supabase/server';
import { LCATable } from '@/components/LCATable';
import { OPTClock } from '@/components/OPTClock';
import { WageBenchmarker } from '@/components/WageBenchmarker';
import { OutreachCRM } from '@/components/OutreachCRM';
import { HeroHeader } from '@/components/HeroHeader';
import { DashboardTabs } from '@/components/DashboardTabs';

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

                <HeroHeader userEmail={session?.user?.email} />

                {/* Widgets Grid */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <OPTClock />
                    <WageBenchmarker />
                </div>

                <DashboardTabs>
                    <LCATable />
                </DashboardTabs>

            </div>

            <OutreachCRM />
        </main>
    );
}
