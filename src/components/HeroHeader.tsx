'use client';

import { motion, type Variants } from 'framer-motion';
import { Radar, Mail, ShieldCheck, Clock, Dices, UserCheck } from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import { useRouter } from 'next/navigation';

const STAT_PILLS = [
    { icon: Mail, label: 'DOL-Verified Direct Contact', color: 'text-indigo-400  bg-indigo-500/10  border-indigo-500/20' },
    { icon: UserCheck, label: 'Direct Hire Detection', color: 'text-blue-400    bg-blue-500/10    border-blue-500/20' },
    { icon: ShieldCheck, label: 'Debarment & Trust Score', color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' },
    { icon: Dices, label: 'Lottery Odds Per Job', color: 'text-amber-400   bg-amber-500/10   border-amber-500/20' },
    { icon: Clock, label: 'OPT Compliance Tracker', color: 'text-purple-400  bg-purple-500/10  border-purple-500/20' },
];

const container: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: 0.08 } },
};

const item: Variants = {
    hidden: { opacity: 0, y: 18 },
    show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: 'easeOut' as const } },
};

export function HeroHeader({ userEmail }: { userEmail?: string | null }) {
    const router = useRouter();

    const handleSignOut = async () => {
        const supabase = createClient();
        await supabase.auth.signOut();
        router.refresh();
    };

    return (
        <motion.header
            className="relative flex flex-col gap-6 pb-8 border-b border-white/10"
            variants={container}
            initial="hidden"
            animate="show"
        >
            {/* Glow behind logo */}
            <div className="absolute -top-10 left-4 w-64 h-32 bg-indigo-600/20 blur-3xl rounded-full pointer-events-none" />

            {/* Top row: logo + sign out */}
            <motion.div variants={item} className="flex justify-between items-center">
                <div className="flex items-center gap-4">
                    {/* Animated logo */}
                    <div className="relative h-14 w-14 rounded-2xl bg-gradient-to-br from-indigo-500 to-blue-600 flex items-center justify-center shadow-xl shadow-indigo-500/30 border border-white/10">
                        <Radar className="w-7 h-7 text-white" />
                        <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-emerald-500 border-2 border-[#030712] animate-pulse" />
                    </div>

                    {/* Title */}
                    <div>
                        <h1 className="text-3xl md:text-4xl font-bold tracking-tight leading-tight">
                            <span className="bg-gradient-to-r from-white via-neutral-100 to-neutral-300 bg-clip-text text-transparent">
                                H-1B Job Finder
                            </span>
                            <span className="mx-2 text-indigo-400 font-light">&</span>
                            <span className="bg-gradient-to-r from-indigo-400 to-blue-400 bg-clip-text text-transparent">
                                Direct Outreach
                            </span>
                        </h1>
                        <p className="text-sm text-neutral-500 mt-1">
                            {userEmail
                                ? `Admin • ${userEmail}`
                                : 'Real LCA data · DOL-verified hiring manager contacts · No ATS, no guesswork'}
                        </p>
                    </div>
                </div>

                {userEmail && (
                    <button
                        onClick={handleSignOut}
                        className="px-4 py-2 rounded-xl text-sm font-medium text-neutral-400 hover:bg-white/5 hover:text-white transition-all border border-transparent hover:border-white/10"
                    >
                        Sign Out
                    </button>
                )}
            </motion.div>

            {/* Stat pills row */}
            <motion.div variants={item} className="flex flex-wrap gap-2">
                {STAT_PILLS.map(({ icon: Icon, label, color }) => (
                    <span
                        key={label}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${color}`}
                    >
                        <Icon className="w-3 h-3" />
                        {label}
                    </span>
                ))}
            </motion.div>
        </motion.header>
    );
}
