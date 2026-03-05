'use client';

import { useState, useEffect } from 'react';
import { differenceInDays, addDays, format, isValid } from 'date-fns';
import { Briefcase, ChevronRight, Calendar, AlertTriangle, GraduationCap, Bell, Shield } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { motion } from 'framer-motion';

export function OPTClock() {
    const [isOpen, setIsOpen] = useState(false);
    const [eadStart, setEadStart] = useState<string>('');
    const [daysUnemployed, setDaysUnemployed] = useState<number>(0);
    const [isSTEM, setIsSTEM] = useState<boolean>(false);
    const [daysLeft, setDaysLeft] = useState<number | null>(null);
    const [stemDeadline, setStemDeadline] = useState<string | null>(null);
    const [gracePeriodEnd, setGracePeriodEnd] = useState<string | null>(null);
    const [marchAlert, setMarchAlert] = useState<string | null>(null);
    const [unemploymentLimit, setUnemploymentLimit] = useState(90);

    useEffect(() => {
        const savedStart = localStorage.getItem('opt_ead_start');
        const savedUnemployed = localStorage.getItem('opt_days_unemployed');
        const savedIsSTEM = localStorage.getItem('opt_is_stem');

        if (savedStart) setEadStart(savedStart);
        if (savedUnemployed) setDaysUnemployed(parseInt(savedUnemployed, 10));
        if (savedIsSTEM) setIsSTEM(savedIsSTEM === 'true');
    }, []);

    useEffect(() => {
        // Standard OPT: 90-day unemployment limit. STEM-OPT Extension: 60-day limit (stricter).
        const maxUnemployment = isSTEM ? 60 : 90;
        setUnemploymentLimit(maxUnemployment);

        if (eadStart) {
            const startDate = new Date(eadStart);
            if (isValid(startDate)) {
                const TOTAL_OPT_DAYS = 365;
                const endDate = addDays(startDate, TOTAL_OPT_DAYS);
                const today = new Date();

                // Days till OPT expires
                const remainingToExpiry = differenceInDays(endDate, today);

                // Days of unemployment left
                const unemploymentRemaining = maxUnemployment - (daysUnemployed || 0);

                // Which is the most pressing deadline?
                if (unemploymentRemaining < remainingToExpiry && unemploymentRemaining > 0) {
                    setDaysLeft(unemploymentRemaining);
                } else {
                    setDaysLeft(remainingToExpiry);
                }

                // STEM Extension window opens 90 days before expiration
                const stemWindowOpens = addDays(endDate, -90);
                setStemDeadline(format(stemWindowOpens, 'MMM d, yyyy'));

                // 60-Day Grace Period after OPT expires
                const graceEnd = addDays(endDate, 60);
                setGracePeriodEnd(format(graceEnd, 'MMM d, yyyy'));

                // March H-1B Registration Window Alert
                const currentYear = today.getFullYear();
                const marchStart = new Date(currentYear, 2, 1); // March 1
                const marchEnd = new Date(currentYear, 2, 31); // March 31
                const daysToMarch = differenceInDays(marchStart, today);

                if (today >= marchStart && today <= marchEnd) {
                    setMarchAlert('🔴 Registration window is OPEN NOW!');
                } else if (daysToMarch > 0 && daysToMarch <= 60) {
                    setMarchAlert(`⚠️ H-1B Registration in ${daysToMarch} days`);
                } else {
                    setMarchAlert(null);
                }

                // Save to localStorage
                localStorage.setItem('opt_ead_start', eadStart);
                localStorage.setItem('opt_days_unemployed', daysUnemployed.toString());
                localStorage.setItem('opt_is_stem', isSTEM.toString());
            } else {
                setDaysLeft(null);
                setStemDeadline(null);
                setGracePeriodEnd(null);
            }
        } else {
            setDaysLeft(null);
            setStemDeadline(null);
            setGracePeriodEnd(null);
        }
    }, [eadStart, daysUnemployed, isSTEM]);

    const isCritical = daysLeft !== null && daysLeft <= 30;

    return (
        <div className="group relative p-6 rounded-3xl border border-white/5 bg-white/[0.02] backdrop-blur-md hover:bg-white/[0.04] transition-all flex flex-col justify-between min-h-[160px] cursor-pointer" onClick={() => !isOpen && setIsOpen(true)}>
            <div className={`absolute top-0 right-0 w-32 h-32 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-150 ${isCritical ? 'bg-red-500/10' : 'bg-indigo-500/10'}`}></div>

            {!isOpen ? (
                // Closed Widget View
                <>
                    <div>
                        <div className="flex items-center gap-3 mb-4">
                            <div className={`p-2 rounded-lg border ${isCritical ? 'bg-red-500/10 border-red-500/20 text-red-400' : 'bg-indigo-500/10 border-indigo-500/20 text-indigo-400'}`}>
                                {isCritical ? <AlertTriangle className="w-4 h-4" /> : <Briefcase className="w-4 h-4" />}
                            </div>
                            <h3 className="font-medium text-neutral-200">OPT Survival Bar</h3>
                            {isSTEM && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                                    <GraduationCap className="w-3 h-3" /> STEM OPT
                                </span>
                            )}
                            {!isSTEM && eadStart && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                                    OPT
                                </span>
                            )}
                        </div>
                        <div className="text-3xl font-light text-white tracking-tight">
                            {daysLeft !== null ? (
                                <>
                                    {daysLeft} <span className="text-sm font-medium text-neutral-500 uppercase tracking-wider">Days {daysLeft > 0 ? 'Left' : 'Overdue'}</span>
                                </>
                            ) : (
                                <span className="text-lg text-neutral-500 font-mono tracking-widest border border-white/10 px-3 py-1 rounded-md bg-black/20">NOT CONFIGURED</span>
                            )}
                        </div>

                        {/* Unemployment Progress Bar */}
                        {daysLeft !== null && (
                            <div className="mt-3">
                                <div className="flex justify-between text-[10px] text-neutral-500 font-mono mb-1">
                                    <span>{daysUnemployed} / {unemploymentLimit} unemployment days used</span>
                                    <span>{unemploymentLimit - daysUnemployed} remaining</span>
                                </div>
                                <div className="w-full bg-white/5 rounded-full h-1.5 overflow-hidden">
                                    <div
                                        className={`h-full rounded-full transition-all ${(daysUnemployed / unemploymentLimit) > 0.75 ? 'bg-red-500' : (daysUnemployed / unemploymentLimit) > 0.5 ? 'bg-amber-500' : 'bg-indigo-500'}`}
                                        style={{ width: `${Math.min((daysUnemployed / unemploymentLimit) * 100, 100)}%` }}
                                    ></div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Deadlines Row */}
                    <div className="space-y-1.5 mt-4">
                        {marchAlert && (
                            <p className="text-[10px] text-amber-400/90 flex items-center gap-1 uppercase tracking-widest font-mono">
                                <Bell className="w-3 h-3" /> {marchAlert}
                            </p>
                        )}
                        {stemDeadline && !isSTEM && (
                            <p className="text-[10px] text-emerald-400/80 flex items-center gap-1 uppercase tracking-widest font-mono">
                                📋 File STEM Extension by: {stemDeadline}
                            </p>
                        )}
                        {isSTEM && stemDeadline && (
                            <p className="text-[10px] text-cyan-400/80 flex items-center gap-1 uppercase tracking-widest font-mono">
                                🎓 STEM OPT Active • 24-month extension
                            </p>
                        )}
                        {gracePeriodEnd && (
                            <p className="text-[10px] text-blue-400/80 flex items-center gap-1 uppercase tracking-widest font-mono">
                                <Shield className="w-3 h-3" /> Grace Period Ends: {gracePeriodEnd}
                            </p>
                        )}
                        {!stemDeadline && (
                            <p className="text-xs text-neutral-500 flex items-center gap-1 group-hover:text-indigo-300 transition-colors">
                                Click to configure parameters <ChevronRight className="w-3 h-3" />
                            </p>
                        )}
                    </div>
                </>
            ) : (
                // Open Configuration View
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="flex flex-col h-full z-10 space-y-4"
                >
                    <div className="flex items-center justify-between mb-2">
                        <h3 className="font-medium text-white text-sm uppercase tracking-widest">Configuration</h3>
                        <button onClick={(e) => { e.stopPropagation(); setIsOpen(false); }} className="text-neutral-500 hover:text-white text-xs">Close</button>
                    </div>

                    <div className="space-y-2">
                        <Label className="text-xs text-neutral-400">EAD Start Date</Label>
                        <div className="relative">
                            <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-neutral-500" />
                            <Input
                                type="date"
                                value={eadStart}
                                onChange={(e) => setEadStart(e.target.value)}
                                className="bg-black/40 border-white/10 text-white pl-8 h-8 text-xs rounded-lg"
                            />
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Label className="text-xs text-neutral-400">Days Accrued Unemployed</Label>
                        <Input
                            type="number"
                            min="0"
                            max={unemploymentLimit}
                            value={daysUnemployed}
                            onChange={(e) => setDaysUnemployed(parseInt(e.target.value) || 0)}
                            className="bg-black/40 border-white/10 text-white h-8 text-xs rounded-lg font-mono"
                        />
                    </div>

                    {/* Visa Status Selector */}
                    <div className="space-y-2">
                        <Label className="text-xs text-neutral-400">Current Visa Status</Label>
                        <div className="grid grid-cols-2 gap-2">
                            <button
                                onClick={(e) => { e.stopPropagation(); setIsSTEM(false); }}
                                className={`py-2 px-3 rounded-lg text-xs font-medium border transition-all ${!isSTEM
                                        ? 'bg-indigo-600/20 border-indigo-500/50 text-indigo-300'
                                        : 'bg-black/30 border-white/10 text-neutral-500 hover:border-white/20'
                                    }`}
                            >
                                🎓 OPT
                                <div className="text-[9px] opacity-60 mt-0.5">90-day limit</div>
                            </button>
                            <button
                                onClick={(e) => { e.stopPropagation(); setIsSTEM(true); }}
                                className={`py-2 px-3 rounded-lg text-xs font-medium border transition-all ${isSTEM
                                        ? 'bg-cyan-600/20 border-cyan-500/50 text-cyan-300'
                                        : 'bg-black/30 border-white/10 text-neutral-500 hover:border-white/20'
                                    }`}
                            >
                                🔬 STEM OPT
                                <div className="text-[9px] opacity-60 mt-0.5">60-day limit</div>
                            </button>
                        </div>
                    </div>

                    <Button
                        className="w-full bg-indigo-600 hover:bg-indigo-500 text-white h-8 mt-2 text-xs"
                        onClick={(e) => { e.stopPropagation(); setIsOpen(false); }}
                    >
                        Save & Calculate
                    </Button>

                    <div className="flex-1"></div>
                    <p className="text-[10px] text-neutral-500 leading-tight">
                        Tracks the unemployment limit against your OPT timeline with STEM extension awareness, March registration alerts, and 60-day grace period calculus.
                    </p>
                </motion.div>
            )}
        </div>
    );
}
