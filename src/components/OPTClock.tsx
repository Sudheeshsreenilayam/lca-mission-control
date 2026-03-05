'use client';

import { useState, useEffect } from 'react';
import { differenceInDays, addDays, format, isValid, parseISO } from 'date-fns';
import { Briefcase, ChevronRight, Calendar, AlertTriangle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { motion, AnimatePresence } from 'framer-motion';

export function OPTClock() {
    const [isOpen, setIsOpen] = useState(false);
    // Default to today just to show *some* calculation if empty
    const [eadStart, setEadStart] = useState<string>('');
    const [daysUnemployed, setDaysUnemployed] = useState<number>(0);
    const [daysLeft, setDaysLeft] = useState<number | null>(null);
    const [stemDeadline, setStemDeadline] = useState<string | null>(null);

    const TOTAL_OPT_DAYS = 365;
    const MAX_UNEMPLOYMENT = 90;

    useEffect(() => {
        // Load saved dates from localStorage
        const savedStart = localStorage.getItem('opt_ead_start');
        const savedUnemployed = localStorage.getItem('opt_days_unemployed');

        if (savedStart) setEadStart(savedStart);
        if (savedUnemployed) setDaysUnemployed(parseInt(savedUnemployed, 10));
    }, []);

    useEffect(() => {
        if (eadStart) {
            const startDate = new Date(eadStart);
            if (isValid(startDate)) {
                // Calculate OPT End Date (1 year from start)
                const endDate = addDays(startDate, TOTAL_OPT_DAYS);
                const today = new Date();

                // Days till OPT expires
                const remainingToExpiry = differenceInDays(endDate, today);

                // Days of unemployment left
                const unemploymentRemaining = MAX_UNEMPLOYMENT - (daysUnemployed || 0);

                // Which is the most pressing deadline?
                // If they are running out of unemployment days faster than the expiry date
                if (unemploymentRemaining < remainingToExpiry && unemploymentRemaining > 0) {
                    setDaysLeft(unemploymentRemaining);
                } else {
                    setDaysLeft(remainingToExpiry);
                }

                // STEM Extension window opens 90 days before expiration
                const stemWindowOpens = addDays(endDate, -90);
                setStemDeadline(format(stemWindowOpens, 'MMM d, yyyy'));

                // Save to localStorage
                localStorage.setItem('opt_ead_start', eadStart);
                localStorage.setItem('opt_days_unemployed', daysUnemployed.toString());
            } else {
                setDaysLeft(null);
                setStemDeadline(null);
            }
        } else {
            setDaysLeft(null);
            setStemDeadline(null);
        }
    }, [eadStart, daysUnemployed]);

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
                            <h3 className="font-medium text-neutral-200">OPT Tracker</h3>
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
                    </div>
                    {stemDeadline ? (
                        <p className="text-[10px] text-emerald-400/80 mt-4 flex items-center gap-1 uppercase tracking-widest font-mono">
                            STEM Window: {stemDeadline}
                        </p>
                    ) : (
                        <p className="text-xs text-neutral-500 mt-4 flex items-center gap-1 group-hover:text-indigo-300 transition-colors">
                            Click to configure parameters <ChevronRight className="w-3 h-3" />
                        </p>
                    )}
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
                            max="90"
                            value={daysUnemployed}
                            onChange={(e) => setDaysUnemployed(parseInt(e.target.value) || 0)}
                            className="bg-black/40 border-white/10 text-white h-8 text-xs rounded-lg font-mono"
                        />
                    </div>

                    <Button
                        className="w-full bg-indigo-600 hover:bg-indigo-500 text-white h-8 mt-2 text-xs"
                        onClick={(e) => { e.stopPropagation(); setIsOpen(false); }}
                    >
                        Save & Calculate
                    </Button>

                    <div className="flex-1"></div>
                    <p className="text-[10px] text-neutral-500 leading-tight">
                        Calculates remaining days using the standard 90-day unemployment limit against your 1-year timeline.
                    </p>
                </motion.div>
            )}
        </div>
    );
}
