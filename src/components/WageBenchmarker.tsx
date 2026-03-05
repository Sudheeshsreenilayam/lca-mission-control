'use client';

import { useState } from 'react';
import { DollarSign, ChevronRight, TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { motion } from 'framer-motion';

export function WageBenchmarker() {
    const [isOpen, setIsOpen] = useState(false);

    // State for the calculator
    const [offerSalary, setOfferSalary] = useState<string>('');
    const [prevailingWage, setPrevailingWage] = useState<string>('125000'); // Default mock prevailing wage

    const calculateDifference = () => {
        const offerNum = parseFloat(offerSalary) || 0;
        const prevailingNum = parseFloat(prevailingWage) || 0;

        if (offerNum === 0 || prevailingNum === 0) return null;

        const diff = offerNum - prevailingNum;
        const percentageDiff = (diff / prevailingNum) * 100;

        return {
            diff,
            percentage: percentageDiff.toFixed(1),
            isPositive: diff > 0,
            isEqual: diff === 0
        };
    };

    const result = calculateDifference();

    return (
        <div className="group relative p-6 rounded-3xl border border-white/5 bg-white/[0.02] backdrop-blur-md hover:bg-white/[0.04] transition-all flex flex-col justify-between min-h-[160px] md:col-span-2 overflow-hidden cursor-pointer" onClick={() => !isOpen && setIsOpen(true)}>
            <div className="absolute top-0 right-0 w-40 h-40 bg-emerald-500/10 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-150"></div>

            {!isOpen ? (
                // Closed Widget View
                <>
                    <div>
                        <div className="flex items-center gap-3 mb-4">
                            <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                                <DollarSign className="w-4 h-4" />
                            </div>
                            <h3 className="font-medium text-neutral-200">Wage Benchmarker</h3>
                        </div>

                        <div className="flex items-end gap-4">
                            <div className="text-3xl font-light text-white tracking-tight">
                                Calculate <span className="text-sm font-medium text-neutral-500 uppercase tracking-wider">LCA Match</span>
                            </div>
                        </div>
                    </div>
                    <p className="text-xs text-neutral-500 mt-4 flex items-center gap-1 group-hover:text-emerald-300 transition-colors">
                        Run complex LCA wage simulations <ChevronRight className="w-3 h-3" />
                    </p>
                </>
            ) : (
                // Open Calculator View
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="flex flex-col h-full z-10 w-full"
                >
                    <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-2">
                            <div className="p-1 rounded-md bg-emerald-500/10 text-emerald-400"><DollarSign className="w-3 h-3" /></div>
                            <h3 className="font-medium text-white text-sm uppercase tracking-widest">Simulator</h3>
                        </div>
                        <button onClick={(e) => { e.stopPropagation(); setIsOpen(false); }} className="text-neutral-500 hover:text-white text-xs">Close</button>
                    </div>

                    <div className="flex flex-col md:flex-row gap-6 mb-4">
                        {/* Inputs */}
                        <div className="space-y-4 flex-1">
                            <div className="space-y-2">
                                <Label className="text-xs text-neutral-400">Target Offer Salary ($)</Label>
                                <Input
                                    type="number"
                                    placeholder="e.g. 130000"
                                    value={offerSalary}
                                    onChange={(e) => setOfferSalary(e.target.value)}
                                    className="bg-black/40 border-white/10 text-emerald-400 h-10 text-sm rounded-lg font-mono focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/50"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label className="text-xs text-neutral-400">LCA Prevailing Wage ($)</Label>
                                <Input
                                    type="number"
                                    value={prevailingWage}
                                    onChange={(e) => setPrevailingWage(e.target.value)}
                                    className="bg-black/40 border-white/10 text-neutral-300 h-10 text-sm rounded-lg font-mono"
                                />
                            </div>
                        </div>

                        {/* Results Panel */}
                        <div className="flex-1 bg-black/20 border border-white/5 rounded-2xl p-4 flex flex-col justify-center relative">
                            {result ? (
                                <div className="text-center">
                                    <div className="text-sm text-neutral-400 uppercase tracking-wider mb-2">Delta Variance</div>
                                    <div className="flex items-center justify-center gap-3">
                                        {result.isPositive ? (
                                            <TrendingUp className="w-6 h-6 text-emerald-400" />
                                        ) : result.isEqual ? (
                                            <Minus className="w-6 h-6 text-blue-400" />
                                        ) : (
                                            <TrendingDown className="w-6 h-6 text-rose-400" />
                                        )}
                                        <div className={`text-4xl font-light tracking-tight ${result.isPositive ? 'text-emerald-400' : result.isEqual ? 'text-blue-400' : 'text-rose-400'}`}>
                                            {result.isPositive ? '+' : ''}{result.percentage}%
                                        </div>
                                    </div>
                                    <div className={`text-xs mt-2 ${result.isPositive ? 'text-emerald-400/70' : result.isEqual ? 'text-blue-400/70' : 'text-rose-400/70'}`}>
                                        {result.isPositive ? 'Exceeds Prevailing Wage' : result.isEqual ? 'Matches Prevailing Wage Exactly' : 'Falls Below Prevailing Wage limit'}
                                    </div>
                                </div>
                            ) : (
                                <div className="text-center opacity-50">
                                    <div className="text-neutral-500 text-sm font-mono tracking-widest uppercase">Waiting for input</div>
                                    <div className="text-xs text-neutral-600 mt-2">Enter offer and prevailing wage</div>
                                </div>
                            )}
                        </div>
                    </div>

                    <p className="text-[10px] text-neutral-500 mt-auto">
                        H-1B regulations require the actual wage paid to the H-1B worker be at least the prevailing wage rate or the actual wage paid by the employer to other employees with similar experience and qualifications, whichever is higher.
                    </p>
                </motion.div>
            )}
        </div>
    );
}
