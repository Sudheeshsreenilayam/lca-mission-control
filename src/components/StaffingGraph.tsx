'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/utils/supabase/client';
import { Loader2, Users, SearchX } from 'lucide-react';

interface StaffingGraphProps {
    searchTerm: string;
}

export function StaffingGraph({ searchTerm }: StaffingGraphProps) {
    const supabase = createClient();
    const [data, setData] = useState<{ employer: string; count: number }[]>([]);
    const [loading, setLoading] = useState(false);
    const [hasSearched, setHasSearched] = useState(false);

    useEffect(() => {
        if (!searchTerm || searchTerm.length < 3) {
            setData([]);
            setHasSearched(false);
            return;
        }

        let isMounted = true;
        setLoading(true);

        const fetchGraphData = async () => {
            try {
                const { data: records, error } = await supabase
                    .from('lca_records')
                    .select('employer_name, secondary_entity_business_name')
                    .ilike('secondary_entity_business_name', `%${searchTerm}%`)
                    .neq('case_status', 'Denied')
                    .limit(1000);

                if (!isMounted) return;

                if (!error && records) {
                    const groups: Record<string, number> = {};
                    records.forEach(r => {
                        const emp = r.employer_name?.trim()?.toUpperCase();
                        const sec = r.secondary_entity_business_name?.trim()?.toUpperCase();
                        if (emp && sec && emp !== sec) {
                            groups[emp] = (groups[emp] || 0) + 1;
                        }
                    });

                    const sorted = Object.entries(groups)
                        .map(([employer, count]) => ({ employer, count }))
                        .sort((a, b) => b.count - a.count)
                        .slice(0, 5);

                    setData(sorted);
                }
            } catch (err) {
                console.error("StaffingGraph Error:", err);
            } finally {
                if (isMounted) {
                    setLoading(false);
                    setHasSearched(true);
                }
            }
        };

        const timeoutId = setTimeout(fetchGraphData, 600);
        return () => {
            isMounted = false;
            clearTimeout(timeoutId);
        };
    }, [searchTerm]);

    if (!searchTerm || searchTerm.length < 3) return null;

    if (!loading && hasSearched && data.length === 0) {
        return (
            <div className="p-6 rounded-3xl border border-white/5 bg-white/[0.02] backdrop-blur-md w-full mb-6 relative overflow-hidden flex items-center gap-4 text-neutral-400">
                <SearchX className="w-5 h-5 opacity-50" />
                <p className="text-sm">No staffing vendors found placing candidates at <b>{searchTerm.toUpperCase()}</b>. They may hire directly or under a different entity name.</p>
            </div>
        );
    }

    const maxCount = data.length > 0 ? Math.max(...data.map(d => d.count)) : 1;

    return (
        <div className="shrink-0 p-6 rounded-3xl border border-white/5 bg-white/[0.02] backdrop-blur-md w-full mb-6 relative overflow-hidden group hover:bg-white/[0.04] transition-all">
            <div className="absolute top-0 right-0 w-32 h-32 rounded-full blur-3xl -mr-10 -mt-10 transition-transform group-hover:scale-150 bg-indigo-500/10"></div>
            <div className="flex flex-wrap items-center gap-3 mb-6 relative z-10 w-full">
                <div className="p-2 rounded-lg border bg-indigo-500/10 border-indigo-500/20 text-indigo-400">
                    <Users className="w-4 h-4" />
                </div>
                <div className="flex-1">
                    <h3 className="font-medium text-neutral-200 flex items-center gap-3">
                        Who's Hiring at "{searchTerm}"?
                        {loading && <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />}
                    </h3>
                    <p className="text-xs text-neutral-500">
                        {loading ? 'Looking up staffing agencies placing candidates here...' : `Staffing agencies that have placed workers at "${searchTerm}" (based on LCA records)`}
                    </p>
                </div>
            </div>

            <div className="space-y-4 relative z-10 min-h-[40px]">
                {loading && data.length === 0 ? (
                    <div className="animate-pulse space-y-4">
                        {[1, 2, 3].map(i => (
                            <div key={i} className="flex flex-col gap-1.5">
                                <div className="flex items-center justify-between">
                                    <div className="h-3 bg-white/10 rounded w-1/3"></div>
                                    <div className="h-3 bg-white/10 rounded w-12"></div>
                                </div>
                                <div className="w-full bg-white/5 rounded-full h-2"></div>
                            </div>
                        ))}
                    </div>
                ) : (
                    data.map((item, index) => {
                        const percentage = (item.count / maxCount) * 100;
                        return (
                            <div key={item.employer} className="flex flex-col gap-1.5">
                                <div className="flex items-center justify-between text-xs">
                                    <span className="text-neutral-300 font-medium truncate pr-4">{item.employer}</span>
                                    <span className="text-neutral-500 font-mono">{item.count} placements</span>
                                </div>
                                <div className="w-full bg-white/5 rounded-full h-2 overflow-hidden">
                                    <div
                                        className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-purple-500 transition-all duration-1000 ease-out"
                                        style={{ width: `${percentage}%` }}
                                    ></div>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>

            {!loading && data.length > 0 && (
                <p className="text-[10px] text-neutral-500 mt-6 leading-tight max-w-2xl relative z-10">
                    *Insight generated by scanning the fastest matches where <b>{searchTerm.toUpperCase()}</b> forms the secondary entity string but the primary sponsor differs.
                </p>
            )}
        </div>
    );
}
