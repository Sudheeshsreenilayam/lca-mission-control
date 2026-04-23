"use client";

import { useEffect, useState, useMemo, useCallback } from 'react';
import { createClient } from '@/utils/supabase/client';
import { ShieldCheck, ShieldAlert, ArrowUpRight, Building2, MapPin, Zap, Plus, Trash2, Search, Loader2, RefreshCcw } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface JobLead {
    id: string;
    job_title: string;
    company_name: string;
    location: string;
    apply_url: string;
    sponsorship_match_score: number;
    meets_wage_level: boolean;
    posted_at: string;
    created_at: string;
}

interface ScraperQuery {
    id: string;
    search_query: string;
    target_state: string | null;
    is_active: boolean;
}

export function LiveLeads() {
    const [leads, setLeads] = useState<JobLead[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    // Filter States
    const [searchQuery, setSearchQuery] = useState('');
    const [showHighMatchOnly, setShowHighMatchOnly] = useState(false);
    const [showWageLeadsOnly, setShowWageLeadsOnly] = useState(false);
    const [locationFilter, setLocationFilter] = useState<'all' | 'remote' | 'onsite'>('all');
    const [selectedState, setSelectedState] = useState<string>('all');
    const [timeFilter, setTimeFilter] = useState<number>(48);

    // Pagination
    const [page, setPage] = useState(1);
    const PAGE_SIZE = 200;

    // Scraper Query States
    const [queries, setQueries] = useState<ScraperQuery[]>([]);
    const [newQuery, setNewQuery] = useState('');
    const [newState, setNewState] = useState('');
    const [isAddingQuery, setIsAddingQuery] = useState(false);
    const [isScraping, setIsScraping] = useState(false);

    const supabase = createClient();

    const fetchLeads = useCallback(async () => {
        try {
            const { data, error } = await supabase
                .from('realtime_job_leads')
                .select('*')
                .order('created_at', { ascending: false });

            if (error) throw error;
            setLeads(data || []);
        } catch (error) {
            console.error('Error fetching leads:', error);
        } finally {
            setIsLoading(false);
        }
    }, [supabase]);

    const fetchQueries = useCallback(async () => {
        try {
            const { data, error } = await supabase
                .from('scraper_queries')
                .select('*')
                .order('created_at', { ascending: true });
            if (error) throw error;
            setQueries(data || []);
        } catch (error) {
            console.error('Error fetching queries:', error);
        }
    }, [supabase]);

    const getTimeAgo = (dateStr: string) => {
        if (!dateStr) return 'Recently';
        const posted = new Date(dateStr);
        const now = new Date();
        const diffMs = now.getTime() - posted.getTime();
        const diffHrs = Math.floor(diffMs / (1000 * 60 * 60));

        if (diffHrs < 1) {
            const diffMins = Math.floor(diffMs / (1000 * 60));
            return `${diffMins}m ago`;
        }
        return `${diffHrs}h ago`;
    };

    const addQuery = async () => {
        const query = newQuery.trim();
        if (!query || isAddingQuery) return;
        setIsAddingQuery(true);
        try {
            const { error } = await supabase
                .from('scraper_queries')
                .insert([{
                    search_query: newQuery.trim(),
                    target_state: newState.trim().toUpperCase() || null
                }]);
            if (error) throw error;
            setNewQuery('');
            setNewState('');
            await fetchQueries(); // Refresh list immediately
        } catch (error) {
            console.error('Error adding query:', error);
        } finally {
            setIsAddingQuery(false);
        }
    };

    const deleteQuery = async (id: string) => {
        try {
            // Optimistically update UI
            setQueries(prev => prev.filter(q => q.id !== id));

            const { error } = await supabase
                .from('scraper_queries')
                .delete()
                .eq('id', id);

            if (error) {
                fetchQueries(); // Rollback on error
                throw error;
            }
        } catch (error) {
            console.error('Error deleting query:', error);
        }
    };

    const triggerScrape = useCallback(async () => {
        if (isScraping) return;
        setIsScraping(true);
        try {
            const response = await fetch('/api/scrape', { method: 'POST' });
            if (!response.ok) throw new Error('Scrape failed');
            await fetchLeads(); // Refresh leads after scrape
        } catch (error) {
            console.error('Error triggering scrape:', error);
        } finally {
            setIsScraping(false);
        }
    }, [isScraping, fetchLeads]);

    useEffect(() => {
        fetchLeads();
        fetchQueries();

        // Subscribe to realtime changes
        const leadsChannel = supabase
            .channel('leads-changes')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'realtime_job_leads' }, () => {
                fetchLeads(); // Refresh on any change (including reset)
            })
            .subscribe();

        const queriesChannel = supabase
            .channel('queries-changes')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'scraper_queries' }, () => {
                fetchQueries();
            })
            .subscribe();

        const sessionScrapeKey = 'lca-initial-scrape-done';
        const hasScrapedThisSession = sessionStorage.getItem(sessionScrapeKey);

        if (!hasScrapedThisSession) {
            triggerScrape();
            sessionStorage.setItem(sessionScrapeKey, 'true');
        }

        return () => {
            supabase.removeChannel(leadsChannel);
            supabase.removeChannel(queriesChannel);
        };
    }, [fetchLeads, fetchQueries, triggerScrape, supabase]);
    const filteredLeads = useMemo(() => {
        return leads.filter(lead => {
            const matchesSearch =
                lead.job_title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                lead.company_name.toLowerCase().includes(searchQuery.toLowerCase());

            const matchesHighMatch = !showHighMatchOnly || lead.sponsorship_match_score >= 80;
            const matchesWage = !showWageLeadsOnly || lead.meets_wage_level;

            const isRemote = lead.location.toLowerCase().includes('remote');
            const matchesLocation =
                locationFilter === 'all' ||
                (locationFilter === 'remote' && isRemote) ||
                (locationFilter === 'onsite' && !isRemote);

            const matchesState =
                selectedState === 'all' ||
                lead.location.toUpperCase().includes(selectedState);

            // Time Filter logic
            if (lead.posted_at) {
                const posted = new Date(lead.posted_at);
                const now = new Date();
                const diffHrs = (now.getTime() - posted.getTime()) / (1000 * 60 * 60);
                if (diffHrs > timeFilter) return false;
            }

            return matchesSearch && matchesHighMatch && matchesWage && matchesLocation && matchesState;
        });
    }, [leads, searchQuery, showHighMatchOnly, showWageLeadsOnly, locationFilter, selectedState, timeFilter]);

    const paginatedLeads = useMemo(() => {
        return filteredLeads.slice(0, page * PAGE_SIZE);
    }, [filteredLeads, page]);

    const US_STATES = [
        { code: 'AL', name: 'Alabama' }, { code: 'AK', name: 'Alaska' }, { code: 'AZ', name: 'Arizona' },
        { code: 'AR', name: 'Arkansas' }, { code: 'CA', name: 'California' }, { code: 'CO', name: 'Colorado' },
        { code: 'CT', name: 'Connecticut' }, { code: 'DE', name: 'Delaware' }, { code: 'FL', name: 'Florida' },
        { code: 'GA', name: 'Georgia' }, { code: 'HI', name: 'Hawaii' }, { code: 'ID', name: 'Idaho' },
        { code: 'IL', name: 'Illinois' }, { code: 'IN', name: 'Indiana' }, { code: 'IA', name: 'Iowa' },
        { code: 'KS', name: 'Kansas' }, { code: 'KY', name: 'Kentucky' }, { code: 'LA', name: 'Louisiana' },
        { code: 'ME', name: 'Maine' }, { code: 'MD', name: 'Maryland' }, { code: 'MA', name: 'Massachusetts' },
        { code: 'MI', name: 'Michigan' }, { code: 'MN', name: 'Minnesota' }, { code: 'MS', name: 'Mississippi' },
        { code: 'MO', name: 'Missouri' }, { code: 'MT', name: 'Montana' }, { code: 'NE', name: 'Nebraska' },
        { code: 'NV', name: 'Nevada' }, { code: 'NH', name: 'New Hampshire' }, { code: 'NJ', name: 'New Jersey' },
        { code: 'NM', name: 'New Mexico' }, { code: 'NY', name: 'New York' }, { code: 'NC', name: 'North Carolina' },
        { code: 'ND', name: 'North Dakota' }, { code: 'OH', name: 'Ohio' }, { code: 'OK', name: 'Oklahoma' },
        { code: 'OR', name: 'Oregon' }, { code: 'PA', name: 'Pennsylvania' }, { code: 'RI', name: 'Rhode Island' },
        { code: 'SC', name: 'South Carolina' }, { code: 'SD', name: 'South Dakota' }, { code: 'TN', name: 'Tennessee' },
        { code: 'TX', name: 'Texas' }, { code: 'UT', name: 'Utah' }, { code: 'VT', name: 'Vermont' },
        { code: 'VA', name: 'Virginia' }, { code: 'WA', name: 'Washington' }, { code: 'WV', name: 'West Virginia' },
        { code: 'WI', name: 'Wisconsin' }, { code: 'WY', name: 'Wyoming' }
    ];

    if (isLoading) {
        return (
            <div className="w-full h-64 flex items-center justify-center border border-white/10 rounded-xl bg-black/40 backdrop-blur-xl">
                <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Scraper Query Management */}
            <div className="bg-indigo-500/5 border border-indigo-500/10 p-5 rounded-2xl backdrop-blur-xl">
                <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center space-x-2">
                        <Search className="w-5 h-5 text-indigo-400" />
                        <h3 className="text-lg font-bold text-white">Advanced Intelligence Engine</h3>
                    </div>
                    <span className="text-[10px] uppercase font-bold text-amber-400 bg-amber-500/10 px-2 py-1 rounded border border-amber-500/20">
                        Manual Update Only
                    </span>
                </div>

                <p className="text-sm text-neutral-400 mb-6 font-medium">
                    Customize your job search criteria. Click 'Scrape Jobs Now' to refresh the feed with the latest roles matching your keywords.
                </p>

                <div className="flex flex-wrap gap-2 mb-6 min-h-[46px]">
                    <AnimatePresence mode="popLayout">
                        {queries.map((q) => (
                            <motion.div
                                key={q.id}
                                initial={{ opacity: 0, scale: 0.8, x: -10 }}
                                animate={{ opacity: 1, scale: 1, x: 0 }}
                                exit={{ opacity: 0, scale: 0.5, y: 10 }}
                                transition={{ type: 'spring', damping: 20, stiffness: 300 }}
                                className="flex items-center space-x-2 bg-white/5 border border-white/10 rounded-full pl-4 pr-1.5 py-1.5 group hover:border-indigo-500/30 transition-all font-medium backdrop-blur-md"
                            >
                                <span className="text-sm text-neutral-300">{q.search_query}</span>
                                {q.target_state && (
                                    <span className="text-[10px] bg-indigo-500/20 text-indigo-300 px-1.5 py-0.5 rounded-full border border-indigo-500/20">
                                        {q.target_state}
                                    </span>
                                )}
                                <button
                                    onClick={() => deleteQuery(q.id)}
                                    className="p-1.5 rounded-full text-neutral-500 hover:text-red-400 hover:bg-red-400/10 transition-colors"
                                >
                                    <Trash2 className="w-3.5 h-3.5" />
                                </button>
                            </motion.div>
                        ))}
                    </AnimatePresence>

                    <div className="flex items-center space-x-2 bg-black/20 border border-white/10 rounded-full p-1 pl-3 overflow-hidden">
                        <input
                            type="text"
                            placeholder="Add role..."
                            value={newQuery}
                            onChange={(e) => setNewQuery(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    e.preventDefault();
                                    addQuery();
                                }
                            }}
                            className="bg-transparent border-none focus:outline-none text-sm text-white w-24 placeholder:text-neutral-600 h-8"
                        />
                        <div className="w-px h-4 bg-white/10" />
                        <select
                            value={newState}
                            onChange={(e) => setNewState(e.target.value)}
                            className="bg-transparent border-none focus:outline-none text-[10px] uppercase text-indigo-400 w-16 appearance-none cursor-pointer"
                        >
                            <option value="">Any State</option>
                            {US_STATES.map(s => (
                                <option key={s.code} value={s.code} className="bg-[#030712]">{s.code}</option>
                            ))}
                        </select>
                        <button
                            type="button"
                            onClick={(e) => {
                                e.preventDefault();
                                addQuery();
                            }}
                            disabled={isAddingQuery || !newQuery.trim()}
                            className="flex-shrink-0 p-1.5 rounded-full bg-indigo-500 text-white hover:bg-indigo-600 disabled:opacity-70 disabled:grayscale transition-all shadow-lg shadow-indigo-500/20 active:scale-95"
                            title="Add search keyword"
                        >
                            <Plus className="w-5 h-5" />
                        </button>
                    </div>
                </div>

                <div className="pt-4 border-t border-white/5 flex justify-end">
                    <button
                        onClick={triggerScrape}
                        disabled={isScraping}
                        className="flex items-center space-x-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-bold shadow-lg shadow-indigo-600/30 transition-all disabled:opacity-70 disabled:cursor-not-allowed group relative overflow-hidden"
                    >
                        {isScraping ? (
                            <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Scanning Thousands of Roles...</span>
                                <motion.div
                                    className="absolute inset-0 bg-white/10"
                                    initial={{ x: '-100%' }}
                                    animate={{ x: '100%' }}
                                    transition={{ duration: 1.5, repeat: Infinity, ease: 'linear' }}
                                />
                            </>
                        ) : (
                            <>
                                <RefreshCcw className="w-4 h-4 group-hover:rotate-180 transition-transform duration-500" />
                                <span>Scrape Jobs Now</span>
                            </>
                        )}
                    </button>
                </div>
            </div>

            {/* Search and Filters */}
            <div className="flex flex-col lg:flex-row gap-4 bg-white/[0.02] border border-white/5 p-4 rounded-xl backdrop-blur-md">
                <div className="flex-1 relative">
                    <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
                    <input
                        type="text"
                        placeholder="Search all roles or companies..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full bg-black/20 border border-white/10 rounded-lg py-2 pl-10 pr-4 text-sm focus:outline-none focus:border-indigo-500/50 transition-colors"
                    />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                    {/* Time Filter Dropdown */}
                    <div className="flex items-center space-x-2 bg-white/5 border border-white/10 rounded-lg px-3 py-1.5">
                        <span className="text-[10px] uppercase font-bold text-neutral-500">Posted:</span>
                        <select
                            value={timeFilter}
                            onChange={(e) => setTimeFilter(Number(e.target.value))}
                            className="bg-transparent text-xs font-medium text-neutral-300 focus:outline-none cursor-pointer appearance-none hover:text-white transition-colors"
                        >
                            <option value={1} className="bg-[#030712]">Last 1h</option>
                            <option value={3} className="bg-[#030712]">Last 3h</option>
                            <option value={12} className="bg-[#030712]">Last 12h</option>
                            <option value={24} className="bg-[#030712]">Last 24h</option>
                            <option value={48} className="bg-[#030712]">Last 48h</option>
                        </select>
                    </div>

                    {/* State Filter */}
                    <div className="flex items-center space-x-2 bg-white/5 border border-white/10 rounded-lg px-3 py-1.5">
                        <MapPin className="w-3.5 h-3.5 text-neutral-500" />
                        <select
                            value={selectedState}
                            onChange={(e) => {
                                setSelectedState(e.target.value);
                                setPage(1); // Reset page on filter change
                            }}
                            className="bg-transparent text-xs font-medium text-neutral-300 focus:outline-none cursor-pointer appearance-none hover:text-white transition-colors"
                        >
                            <option value="all" className="bg-[#030712]">All States</option>
                            {US_STATES.map(s => (
                                <option key={s.code} value={s.code} className="bg-[#030712]">{s.name} ({s.code})</option>
                            ))}
                        </select>
                    </div>
                    <button
                        onClick={() => setShowHighMatchOnly(!showHighMatchOnly)}
                        className={`flex items-center space-x-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all
                        ${showHighMatchOnly
                                ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-300'
                                : 'bg-white/5 border-white/10 text-neutral-400 hover:bg-white/10'}`}
                    >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>High Match (&gt;80%)</span>
                    </button>

                    <button
                        onClick={() => setShowWageLeadsOnly(!showWageLeadsOnly)}
                        className={`flex items-center space-x-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all
                        ${showWageLeadsOnly
                                ? 'bg-green-500/20 border-green-500/50 text-green-300'
                                : 'bg-white/5 border-white/10 text-neutral-400 hover:bg-white/10'}`}
                    >
                        <Zap className="w-3.5 h-3.5" />
                        <span>Wage Level 3/4</span>
                    </button>

                    <div className="flex items-center bg-white/5 border border-white/10 rounded-lg p-1">
                        {(['all', 'remote', 'onsite'] as const).map((loc) => (
                            <button
                                key={loc}
                                onClick={() => setLocationFilter(loc)}
                                className={`px-3 py-1 rounded-md text-[10px] uppercase font-bold transition-all
                            ${locationFilter === loc
                                        ? 'bg-indigo-500 text-white'
                                        : 'text-neutral-500 hover:text-neutral-300'}`}
                            >
                                {loc}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {filteredLeads.length === 0 ? (
                <div className="w-full h-64 flex flex-col items-center justify-center border border-white/10 rounded-xl bg-black/40 backdrop-blur-xl text-neutral-400">
                    <Building2 className="w-8 h-8 mb-3 opacity-50" />
                    <p>No jobs match your current filters.</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <AnimatePresence>
                        {paginatedLeads.map((lead) => (
                            <motion.a
                                key={lead.id}
                                layout
                                initial={{ opacity: 0, y: 20 }}
                                animate={{ opacity: 1, y: 0 }}
                                href={lead.apply_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="group relative flex flex-col p-4 sm:p-5 rounded-xl border border-white/10 bg-black/40 backdrop-blur-xl hover:bg-white/[0.02] hover:border-indigo-500/50 transition-all duration-300"
                            >
                                {/* Header Info */}
                                <div className="flex justify-between items-start mb-3">
                                    <div className="flex flex-col min-w-0 pr-4 drop-shadow-sm flex-1">
                                        <div className="flex items-center space-x-2 mb-1">
                                            <span className="text-[10px] uppercase font-bold text-indigo-400/80 bg-indigo-500/5 px-1.5 py-0.5 rounded border border-indigo-500/10">
                                                {getTimeAgo(lead.posted_at)}
                                            </span>
                                        </div>
                                        <span className="font-semibold text-lg text-white group-hover:text-indigo-400 line-clamp-2 leading-tight">
                                            {lead.job_title}
                                        </span>
                                    </div>
                                    {lead.sponsorship_match_score >= 80 ? (
                                        <div className="flex flex-col items-end shrink-0 bg-green-500/10 text-green-400 border border-green-500/20 px-2 py-1 rounded-md">
                                            <span className="text-xs font-medium uppercase">Match</span>
                                            <span className="text-lg font-bold">{lead.sponsorship_match_score}%</span>
                                        </div>
                                    ) : (
                                        <div className="flex flex-col items-end shrink-0 bg-yellow-500/10 text-yellow-500 border border-yellow-500/20 px-2 py-1 rounded-md">
                                            <span className="text-xs font-medium uppercase">Match</span>
                                            <span className="text-lg font-bold">{lead.sponsorship_match_score}%</span>
                                        </div>
                                    )}
                                </div>

                                <div className="flex items-center text-neutral-400 text-sm mb-4 space-x-4">
                                    <span className="flex items-center space-x-1.5 font-medium text-neutral-300">
                                        <Building2 className="w-4 h-4" />
                                        <span className="truncate max-w-[120px]">{lead.company_name}</span>
                                    </span>
                                    <span className="flex items-center space-x-1 whitespace-nowrap">
                                        <MapPin className="w-4 h-4" />
                                        <span className="truncate max-w-[120px]">{lead.location}</span>
                                    </span>
                                </div>

                                <div className="flex items-center justify-between mt-auto pt-4 border-t border-white/5">
                                    <div className="flex items-center space-x-2">
                                        {lead.meets_wage_level ? (
                                            <div className="flex items-center space-x-1 text-xs text-indigo-300 bg-indigo-500/10 px-2 py-1 rounded border border-indigo-500/20">
                                                <ShieldCheck className="w-3.5 h-3.5" />
                                                <span>Wage Lvl 3/4</span>
                                            </div>
                                        ) : (
                                            <div className="flex items-center space-x-1 text-xs text-neutral-400 bg-neutral-800/50 px-2 py-1 rounded border border-white/5">
                                                <ShieldAlert className="w-3.5 h-3.5" />
                                                <span>Not Confirmed</span>
                                            </div>
                                        )}
                                    </div>

                                    <div className="flex items-center space-x-1 text-sm text-neutral-400 group-hover:text-indigo-400 transition-colors">
                                        <span>Apply</span>
                                        <ArrowUpRight className="w-4 h-4 opacity-50 group-hover:opacity-100 transition-opacity" />
                                    </div>
                                </div>
                            </motion.a>
                        ))}
                    </AnimatePresence>
                </div>
            )}

            {filteredLeads.length > page * PAGE_SIZE && (
                <div className="flex justify-center pt-8 pb-12">
                    <button
                        onClick={() => setPage(p => p + 1)}
                        className="px-8 py-3 bg-white/5 border border-white/10 rounded-xl hover:bg-white/10 hover:border-indigo-500/50 text-neutral-300 font-bold transition-all flex items-center space-x-2 uppercase tracking-wider text-xs"
                    >
                        <span>Load More Hits</span>
                        <Zap className="w-4 h-4 text-indigo-400" />
                    </button>
                </div>
            )}
        </div>
    );
}
