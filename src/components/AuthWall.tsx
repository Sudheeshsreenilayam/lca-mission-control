'use client';

import { useState } from 'react';
import { createClient } from '@/utils/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Rocket, ShieldAlert, LockKeyhole } from 'lucide-react';
import { motion } from 'framer-motion';

export function AuthWall({ children, session, isWhitelisted }: { children: React.ReactNode, session: any, isWhitelisted: boolean }) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [isLogin, setIsLogin] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);

    const supabase = createClient();

    const handleAuth = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        setError(null);
        setMessage(null);

        try {
            if (isLogin) {
                const { error } = await supabase.auth.signInWithPassword({ email, password });
                if (error) throw error;
                window.location.reload();
            } else {
                const { error } = await supabase.auth.signUp({ email, password });
                if (error) throw error;
                setMessage('Registration successful! Check your email if verification is required, or sign in.');
                setIsLogin(true);
            }
        } catch (err: any) {
            setError(err.message);
        } finally {
            setIsLoading(false);
        }
    };

    const handleLogout = async () => {
        await supabase.auth.signOut();
        window.location.reload();
    };

    const containerVariants: any = {
        hidden: { opacity: 0, y: 30 },
        visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: "easeOut", staggerChildren: 0.1 } }
    };

    const itemVariants: any = {
        hidden: { opacity: 0, y: 10 },
        visible: { opacity: 1, y: 0, transition: { duration: 0.4 } }
    };

    // State 1: Not Logged In -> Show Premium Login/Register Form
    if (!session) {
        return (
            <div className="relative flex flex-col items-center justify-center min-h-screen bg-[#030712] overflow-hidden selection:bg-indigo-500/30">

                {/* Background Effects */}
                <div className="absolute inset-0 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-20 brightness-100 contrast-150"></div>
                <div className="absolute top-0 right-0 -mr-40 -mt-40 w-96 h-96 rounded-full bg-indigo-600/20 blur-[100px] pointer-events-none"></div>
                <div className="absolute bottom-0 left-0 -ml-40 -mb-40 w-[30rem] h-[30rem] rounded-full bg-blue-900/20 blur-[120px] pointer-events-none"></div>

                <motion.div
                    className="relative z-10 w-full max-w-[420px] p-4"
                    initial="hidden"
                    animate="visible"
                    variants={containerVariants}
                >
                    <div className="backdrop-blur-2xl bg-white/[0.02] border border-white/[0.05] shadow-2xl shadow-black/50 rounded-3xl p-8 overflow-hidden relative">

                        {/* Inner glow line */}
                        <div className="absolute top-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-indigo-500/50 to-transparent"></div>

                        <motion.div variants={itemVariants} className="flex flex-col items-center mb-8">
                            <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 flex items-center justify-center shadow-lg shadow-indigo-500/20 mb-4">
                                <Rocket className="w-6 h-6 text-white" />
                            </div>
                            <h1 className="text-2xl font-semibold tracking-tight text-white mb-1">Mission Control</h1>
                            <p className="text-sm text-neutral-400 text-center">
                                The International Scholar's Career Engine
                            </p>
                        </motion.div>

                        <form onSubmit={handleAuth} className="space-y-5">
                            <motion.div variants={itemVariants} className="space-y-2">
                                <Label htmlFor="email" className="text-xs font-medium text-neutral-300 uppercase tracking-wider">Email Address</Label>
                                <div className="relative">
                                    <Input
                                        id="email"
                                        type="email"
                                        placeholder="scholar@university.edu"
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        className="bg-black/20 border-white/10 text-white placeholder:text-neutral-600 h-11 px-4 rounded-xl focus:ring-1 focus:ring-indigo-500/50 focus:border-indigo-500/50 transition-all"
                                        required
                                    />
                                </div>
                            </motion.div>

                            <motion.div variants={itemVariants} className="space-y-2">
                                <Label htmlFor="password" className="text-xs font-medium text-neutral-300 uppercase tracking-wider">Password</Label>
                                <Input
                                    id="password"
                                    type="password"
                                    value={password}
                                    placeholder="••••••••"
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="bg-black/20 border-white/10 text-white placeholder:text-neutral-600 h-11 px-4 rounded-xl focus:ring-1 focus:ring-indigo-500/50 focus:border-indigo-500/50 transition-all font-mono tracking-widest"
                                    required
                                />
                            </motion.div>

                            <motion.div variants={itemVariants}>
                                {error && <div className="text-sm text-red-400 bg-red-400/10 p-3 rounded-xl border border-red-400/20 mb-4 flex items-start gap-2"><ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />{error}</div>}
                                {message && <div className="text-sm text-emerald-400 bg-emerald-400/10 p-3 rounded-xl border border-emerald-400/20 mb-4">{message}</div>}

                                <Button type="submit" className="w-full h-11 bg-white text-black hover:bg-neutral-200 transition-colors rounded-xl font-medium" disabled={isLoading}>
                                    {isLoading ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : (isLogin ? 'Initialize Uplink' : 'Request Clearance')}
                                </Button>
                            </motion.div>
                        </form>

                        <motion.div variants={itemVariants} className="mt-8 pt-6 border-t border-white/10">
                            <div className="text-sm text-neutral-400 text-center">
                                {isLogin ? "No clearance code? " : "Already verified? "}
                                <button
                                    onClick={() => { setIsLogin(!isLogin); setError(null); setMessage(null); }}
                                    className="text-white hover:text-indigo-300 font-medium transition-colors"
                                >
                                    {isLogin ? 'Request Access' : 'Sign In'}
                                </button>
                            </div>
                            {!isLogin && (
                                <p className="text-[11px] text-neutral-500 text-center mt-4 leading-relaxed">
                                    System access is strictly monitored. F-1 scholars require manual verification by mission control before dashboard telemetry is activated.
                                </p>
                            )}
                        </motion.div>

                    </div>
                </motion.div>
            </div>
        );
    }

    // State 2: Logged In, but NOT Whitelisted
    if (!isWhitelisted) {
        return (
            <div className="relative flex flex-col items-center justify-center min-h-screen bg-[#030712] overflow-hidden">

                {/* Background Effects */}
                <div className="absolute inset-0 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-20 brightness-100 contrast-150"></div>
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[40rem] h-[40rem] rounded-full bg-amber-600/10 blur-[120px] pointer-events-none"></div>

                <motion.div
                    className="relative z-10 w-full max-w-md p-4"
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.5, ease: "easeOut" }}
                >
                    <div className="backdrop-blur-2xl bg-amber-950/20 border border-amber-500/20 shadow-2xl shadow-amber-900/20 rounded-3xl p-8 text-center relative overflow-hidden">

                        <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-transparent via-amber-500 to-transparent"></div>

                        <div className="mx-auto w-16 h-16 rounded-full bg-amber-500/10 flex items-center justify-center mb-6 border border-amber-500/20">
                            <LockKeyhole className="w-8 h-8 text-amber-500" />
                        </div>

                        <h2 className="text-2xl font-bold text-white mb-2">Clearance Pending</h2>
                        <p className="text-neutral-400 text-sm mb-6 leading-relaxed">
                            Your identity <span className="text-neutral-200 font-mono text-xs bg-white/5 py-0.5 px-2 rounded-md">{session.user.email}</span> is registered in the database, but awaiting manual administrator approval.
                        </p>

                        <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-4 mb-8">
                            <p className="text-xs text-amber-200/80 leading-relaxed text-left">
                                SYSTEM DIAGNOSTIC:<br />
                                STATUS: INACTIVE<br />
                                OVERRIDE REQUIRED: TRUE<br />
                                Please wait for the whitelisting process to complete to access telemetry data.
                            </p>
                        </div>

                        <Button variant="ghost" onClick={handleLogout} className="text-neutral-400 hover:text-white hover:bg-white/5 w-full rounded-xl">
                            Abort Connection
                        </Button>
                    </div>
                </motion.div>
            </div>
        );
    }

    // State 3: Logged In AND Whitelisted -> Show the children (Dashboard)
    return <>{children}</>;
}
