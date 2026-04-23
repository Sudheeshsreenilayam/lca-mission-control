'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/utils/supabase/client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Loader2, Search, Send, BookmarkPlus, ExternalLink, ShieldCheck, Landmark, Dices, Building2, AlertTriangle, Ban, UserCheck, Users } from 'lucide-react';

// Helper to normalise strings (trim & uppercase) for reliable matching
const normalize = (s: string) => s.trim().toUpperCase();
import { format } from 'date-fns';
import { StaffingGraph } from './StaffingGraph';

type LCARecord = {
    case_number: string;
    job_title: string;
    employer_name: string;
    end_client_name: string | null;
    worksite_city: string;
    worksite_state: string;
    prevailing_wage: number;
    wage_rate_of_pay_from: number;
    visa_class: string;
    case_status: string;
    decision_date: string;
    poc_email: string;
    poc_phone_number: string;
    employer_lca_count?: number;
    // Supplemental fields (enriched after fetch)
    is_cap_exempt?: boolean;
    total_h1b_approvals?: number;
    vendor_placement_count?: number;
    vendor_placement_client?: string;
    // Trust & Transparency fields
    willful_violator?: string;      // 'Y' or 'N' from DOL LCA filing
    is_debarred?: boolean;          // from debarred_employers table
    debarment_end_date?: string;    // ISO date string
    debarment_reason?: string;
};

export function LCATable() {
    const [data, setData] = useState<LCARecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedState, setSelectedState] = useState('');
    const [selectedVisa, setSelectedVisa] = useState('');
    const [selectedLevel, setSelectedLevel] = useState('');
    const [sortBy, setSortBy] = useState<'recent' | 'odds'>('recent');
    const [noLotteryOnly, setNoLotteryOnly] = useState(false);
    const [directHireOnly, setDirectHireOnly] = useState(false);
    const [page, setPage] = useState(0);
    const [hasMore, setHasMore] = useState(true);
    const PAGE_SIZE = 200;
    const supabase = createClient();

    // DOL wage level tiers (same thresholds used for lottery odds badges)
    const LEVEL_RANGES: Record<string, { min: number; max: number }> = {
        'entry': { min: 0, max: 54999 },
        'mid': { min: 55000, max: 109999 },
        'senior': { min: 110000, max: Infinity },
    };

    // Client-side derived list — applies level, No Lottery, Direct Hire filters, and sort
    const displayData = (() => {
        let result = [...data];

        if (selectedLevel && LEVEL_RANGES[selectedLevel]) {
            const { min, max } = LEVEL_RANGES[selectedLevel];
            result = result.filter(r => (r.prevailing_wage ?? 0) >= min && (r.prevailing_wage ?? 0) <= max);
        }

        if (noLotteryOnly) {
            result = result.filter(r => r.is_cap_exempt === true);
        }

        if (directHireOnly) {
            result = result.filter(r => !r.end_client_name || r.end_client_name === r.employer_name);
        }

        if (sortBy === 'odds') {
            result = result.sort((a, b) => (b.prevailing_wage ?? 0) - (a.prevailing_wage ?? 0));
        }

        return result;
    })();

    const US_STATES = [
        "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA", "HI", "ID",
        "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS",
        "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK",
        "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV",
        "WI", "WY"
    ];

    const VISA_CLASSES = ["H-1B", "E-3 Australian", "H-1B1 Singapore", "H-1B1 Chile"];

    // Enrich records with employer_metadata (Cap-Exempt) and vendor insight
    const enrichRecords = async (records: LCARecord[]): Promise<LCARecord[]> => {
        const uniqueEmployers = [...new Set(records.map(r => r.employer_name))];

        // 1. Fetch Cap-Exempt status from employer_metadata
        const { data: metaData } = await supabase
            .from('employer_metadata')
            .select('employer_name, is_cap_exempt, total_h1b_approvals')
            .in('employer_name', uniqueEmployers.map(normalize));

        const metaMap = new Map<string, { is_cap_exempt: boolean; total_h1b_approvals: number }>();
        metaData?.forEach(m => metaMap.set(normalize(m.employer_name), m));

        // Helper for batching requests
        const chunkArray = <T,>(arr: T[], size: number): T[][] =>
            Array.from({ length: Math.ceil(arr.length / size) }, (v, i) =>
                arr.slice(i * size, i * size + size)
            );

        // 2. Sponsor Scorecard: LCA filing counts
        const countsByEmployer: Record<string, number> = {};
        for (const chunk of chunkArray(uniqueEmployers, 25)) {
            await Promise.all(chunk.map(async (empName) => {
                const { count } = await supabase
                    .from('lca_records')
                    .select('*', { count: 'exact', head: true })
                    .eq('employer_name', empName);
                countsByEmployer[empName] = count || 0;
            }));
        }

        // 3. Vendor Placement Insight: for employers with end_clients, check placement volume
        const vendorPairs = records
            .filter(r => r.end_client_name && r.employer_name !== r.end_client_name)
            .map(r => ({ employer: r.employer_name, client: r.end_client_name! }));

        const uniquePairs = [...new Map(vendorPairs.map(p => [`${p.employer}|${p.client}`, p])).values()];

        const vendorInsights: Record<string, { count: number; client: string }> = {};
        for (const chunk of chunkArray(uniquePairs, 25)) {
            await Promise.all(chunk.map(async (pair) => {
                const { count } = await supabase
                    .from('lca_records')
                    .select('*', { count: 'exact', head: true })
                    .eq('employer_name', pair.employer)
                    .eq('end_client_name', pair.client);
                if ((count || 0) > 1) {
                    vendorInsights[pair.employer] = { count: count || 0, client: pair.client };
                }
            }));
        }

        // 4. Debarred employer lookup
        const { data: debarredData } = await supabase
            .from('debarred_employers')
            .select('employer_name, is_debarred, debarment_end_date, reason')
            .in('employer_name', uniqueEmployers.map(normalize));

        const debarredMap = new Map<string, { is_debarred: boolean; debarment_end_date: string | null; reason: string | null }>();
        debarredData?.forEach(d => debarredMap.set(normalize(d.employer_name), d));

        // Merge all enrichments
        return records.map(record => {
            const meta = metaMap.get(normalize(record.employer_name));
            const vendor = vendorInsights[record.employer_name];
            const debarred = debarredMap.get(normalize(record.employer_name));
            return {
                ...record,
                employer_lca_count: countsByEmployer[record.employer_name],
                is_cap_exempt: meta?.is_cap_exempt || false,
                total_h1b_approvals: meta?.total_h1b_approvals || 0,
                vendor_placement_count: vendor?.count,
                vendor_placement_client: vendor?.client,
                is_debarred: debarred?.is_debarred || false,
                debarment_end_date: debarred?.debarment_end_date || undefined,
                debarment_reason: debarred?.reason || undefined,
            };
        });
    };

    const fetchRecords = async (pageIndex: number, append: boolean) => {
        if (append) setLoadingMore(true); else setLoading(true);

        let query = supabase
            .from('lca_records')
            .select('*')
            .eq('case_status', 'Certified');

        if (searchTerm) {
            query = query.or(`job_title.ilike.%${searchTerm}%,employer_name.ilike.%${searchTerm}%,end_client_name.ilike.%${searchTerm}%`);
        }
        if (selectedState) query = query.eq('worksite_state', selectedState);
        if (selectedVisa) query = query.eq('visa_class', selectedVisa);

        const { data: records, error } = await query
            .order('decision_date', { ascending: false })
            .range(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE - 1);

        if (!error && records) {
            const enriched = await enrichRecords(records);
            setData(prev => append ? [...prev, ...enriched] : enriched);
            setHasMore(records.length === PAGE_SIZE);
        }
        if (append) setLoadingMore(false); else setLoading(false);
    };

    // Initial load + filter/search changes (resets to page 0)
    useEffect(() => {
        setPage(0);
        fetchRecords(0, false);
    }, [searchTerm, selectedState, selectedVisa]);

    const handleLoadMore = () => {
        const nextPage = page + 1;
        setPage(nextPage);
        fetchRecords(nextPage, true);
    };

    const generateMailto = (record: LCARecord) => {
        const subject = encodeURIComponent(`Application for ${record.job_title} role at ${record.employer_name}`);
        const body = encodeURIComponent(
            `Hi,\n\nI noticed you hold LCAs for ${record.job_title} positions at ${record.employer_name} in ${record.worksite_city}, ${record.worksite_state}. ` +
            `I am a highly qualified international student currently on OPT/STEM OPT with strong relevant experience.\n\n` +
            `I have attached my resume for your review. Are you currently sourcing for this or similar roles?\n\nBest regards,\n[Your Name]`
        );
        return `mailto:${record.poc_email}?subject=${subject}&body=${body}`;
    };

    const handleSaveLead = async (record: LCARecord) => {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.user) return;

        const { error } = await supabase
            .from('saved_leads')
            .insert([{
                user_id: session.user.id,
                case_number: record.case_number
            }]);

        if (!error) {
            console.log("Lead saved successfully");
        } else {
            console.error("Error saving lead:", error);
        }
    };

    // --- Badge Renderers ---

    const getScorecardBadge = (count: number = 0) => {
        if (count > 500) {
            return <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">High-Volume Sponsor ({count.toLocaleString()} LCAs)</span>;
        }
        if (count > 50) {
            return <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-blue-500/10 text-blue-400 border border-blue-500/20">Active Sponsor ({count.toLocaleString()} LCAs)</span>;
        }
        return <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-neutral-500/10 text-neutral-400 border border-white/10">Small Sponsor ({count.toLocaleString()} LCAs)</span>;
    };

    const getCapExemptBadge = (isCapExempt: boolean | undefined) => {
        if (!isCapExempt) return null;
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-green-500/10 text-green-400 border border-green-500/20">
                <Landmark className="w-3 h-3" /> No Lottery Required ✓
            </span>
        );
    };

    const getLotteryOddsBadge = (wage: number) => {
        // FY2027 wage-weighted lottery: approximate tiers from prevailing wage
        // Level 1: < $55k (17th percentile) → ~15.29%
        // Level 2: $55k-$80k (34th-50th) → ~30.58%
        // Level 3: $80k-$110k (51st-67th) → ~45.87%
        // Level 4: > $110k (68th+) → ~61.16%
        let level: number;
        let prob: string;
        let color: string;

        if (wage >= 110000) {
            level = 4; prob = '61.16%'; color = 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20';
        } else if (wage >= 80000) {
            level = 3; prob = '45.87%'; color = 'text-blue-400 bg-blue-500/10 border-blue-500/20';
        } else if (wage >= 55000) {
            level = 2; prob = '30.58%'; color = 'text-amber-400 bg-amber-500/10 border-amber-500/20';
        } else {
            level = 1; prob = '15.29%'; color = 'text-red-400 bg-red-500/10 border-red-500/20';
        }

        return (
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium border ${color}`}>
                <Dices className="w-3 h-3" /> Lottery Odds: {prob}
            </span>
        );
    };

    const getVendorPlacementBadge = (record: LCARecord) => {
        if (!record.vendor_placement_count || !record.vendor_placement_client) return null;
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-purple-500/10 text-purple-400 border border-purple-500/20">
                <Building2 className="w-3 h-3" /> {record.vendor_placement_count} placements at {record.vendor_placement_client}
            </span>
        );
    };

    // Trust Score badges: Level 2 (debarred) and Level 1 (willful violator)
    const getTrustBadges = (record: LCARecord) => {
        const badges = [];

        if (record.is_debarred) {
            const endDate = record.debarment_end_date
                ? new Date(record.debarment_end_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                : 'Unknown date';
            badges.push(
                <span
                    key="debarred"
                    title="This employer has been formally debarred by the DOL and is INELIGIBLE to sponsor H-1B visas during this period."
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-red-600/20 text-red-400 border border-red-500/40 cursor-help"
                >
                    <Ban className="w-3 h-3" /> Debarred until {endDate}
                </span>
            );
        } else if (record.willful_violator === 'Y') {
            badges.push(
                <span
                    key="violator"
                    title="This employer has been flagged by the DOL for willful labor violations. Proceed with caution regarding sponsorship reliability."
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-orange-500/10 text-orange-400 border border-orange-500/20 cursor-help"
                >
                    <AlertTriangle className="w-3 h-3" /> History of Violations
                </span>
            );
        }

        return badges.length > 0 ? <>{badges}</> : null;
    };

    // Direct Hire vs Staffing badge
    const getHireBadge = (record: LCARecord) => {
        const isDirectHire = !record.end_client_name || record.end_client_name === record.employer_name;
        if (isDirectHire) {
            return (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-green-500/10 text-green-400 border border-green-500/20">
                    <UserCheck className="w-3 h-3" /> Direct Hire
                </span>
            );
        }
        return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">
                <Users className="w-3 h-3" /> Staffing/Vendor
            </span>
        );
    };

    return (
        <div className="flex flex-col h-full bg-black/40 backdrop-blur-xl border border-white/10 rounded-3xl overflow-hidden shadow-2xl relative">
            <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff05_1px,transparent_1px),linear-gradient(to_bottom,#ffffff05_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_60%_at_50%_0%,#000_70%,transparent_100%)] pointer-events-none"></div>

            <div className="p-6 md:p-8 flex flex-col md:flex-row gap-4 items-center justify-between border-b border-white/5 relative z-10">
                <div className="flex-1 w-full max-w-xl relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
                    <Input
                        type="text"
                        placeholder="Search by Job Role, Employer, or End-Client..."
                        className="w-full bg-white/[0.03] border-white/10 text-white pl-10 h-11 rounded-xl focus:border-indigo-500/50 focus:ring-1 focus:ring-indigo-500/50"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
                <div className="flex items-center gap-3 w-full md:w-auto flex-wrap">
                    <select
                        className="bg-white/[0.03] border border-white/10 text-white outline-none rounded-xl h-11 px-3 text-sm focus:border-indigo-500/50 cursor-pointer appearance-none min-w-[120px]"
                        value={selectedState}
                        onChange={(e) => setSelectedState(e.target.value)}
                    >
                        <option value="" className="bg-neutral-900">All States</option>
                        {US_STATES.map(state => (
                            <option key={state} value={state} className="bg-neutral-900">{state}</option>
                        ))}
                    </select>

                    <select
                        className="bg-white/[0.03] border border-white/10 text-white outline-none rounded-xl h-11 px-3 text-sm focus:border-indigo-500/50 cursor-pointer appearance-none min-w-[140px]"
                        value={selectedVisa}
                        onChange={(e) => setSelectedVisa(e.target.value)}
                    >
                        <option value="" className="bg-neutral-900">All Visas</option>
                        {VISA_CLASSES.map(vc => (
                            <option key={vc} value={vc} className="bg-neutral-900">{vc}</option>
                        ))}
                    </select>

                    <select
                        className="bg-white/[0.03] border border-white/10 text-white outline-none rounded-xl h-11 px-3 text-sm focus:border-indigo-500/50 cursor-pointer appearance-none min-w-[150px]"
                        value={selectedLevel}
                        onChange={(e) => setSelectedLevel(e.target.value)}
                    >
                        <option value="" className="bg-neutral-900">All Levels</option>
                        <option value="entry" className="bg-neutral-900">🟡 Entry (under $55k)</option>
                        <option value="mid" className="bg-neutral-900">🔵 Mid ($55k–$110k)</option>
                        <option value="senior" className="bg-neutral-900">🟢 Senior ($110k+)</option>
                    </select>

                    <select
                        className="bg-white/[0.03] border border-white/10 text-white outline-none rounded-xl h-11 px-3 text-sm focus:border-indigo-500/50 cursor-pointer appearance-none min-w-[160px]"
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as 'recent' | 'odds')}
                    >
                        <option value="recent" className="bg-neutral-900">Sort: Most Recent</option>
                        <option value="odds" className="bg-neutral-900">Sort: Highest Odds ↓</option>
                    </select>

                    <button
                        onClick={() => setNoLotteryOnly(v => !v)}
                        className={`h-11 px-4 rounded-xl text-sm font-medium border transition-all whitespace-nowrap ${noLotteryOnly
                            ? 'bg-green-500/20 border-green-500/40 text-green-400'
                            : 'bg-white/[0.03] border-white/10 text-neutral-400 hover:text-white hover:bg-white/[0.06]'
                            }`}
                    >
                        ✓ No Lottery Only
                    </button>

                    <button
                        onClick={() => setDirectHireOnly(v => !v)}
                        className={`h-11 px-4 rounded-xl text-sm font-medium border transition-all whitespace-nowrap ${directHireOnly
                            ? 'bg-blue-500/20 border-blue-500/40 text-blue-400'
                            : 'bg-white/[0.03] border-white/10 text-neutral-400 hover:text-white hover:bg-white/[0.06]'
                            }`}
                    >
                        <UserCheck className="w-3.5 h-3.5 inline mr-1" />Direct Hire Only
                    </button>
                </div>
            </div>

            <div className="flex-1 overflow-auto relative z-10 min-h-[400px]">
                {searchTerm && searchTerm.length >= 3 && (
                    <div className="px-6 pt-6">
                        <StaffingGraph searchTerm={searchTerm} />
                    </div>
                )}

                {loading ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/50 backdrop-blur-sm z-20">
                        <Loader2 className="w-8 h-8 animate-spin text-indigo-500 mb-4" />
                        <p className="text-neutral-400 font-mono text-sm tracking-widest uppercase">Querying Matrix...</p>
                    </div>
                ) : null}

                <table className="w-full text-sm text-left">
                    <thead className="text-xs uppercase bg-white/[0.02] text-neutral-400 sticky top-0 z-10 backdrop-blur-lg">
                        <tr>
                            <th className="px-6 py-4 font-medium tracking-wider">Role & Location</th>
                            <th className="px-6 py-4 font-medium tracking-wider">Employer & Client</th>
                            <th className="px-6 py-4 font-medium tracking-wider">Wage & Odds</th>
                            <th className="px-6 py-4 font-medium tracking-wider text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                        {data.length === 0 && !loading && (
                            <tr>
                                <td colSpan={4} className="px-6 py-12 text-center text-neutral-500">
                                    No jobs found matching your search. Try different keywords or filters.
                                </td>
                            </tr>
                        )}
                        {displayData.length === 0 && data.length > 0 && !loading && (
                            <tr>
                                <td colSpan={4} className="px-6 py-12 text-center text-neutral-500">
                                    No jobs match your active filters. Try adjusting Level, Sort, or the No Lottery toggle.
                                </td>
                            </tr>
                        )}
                        {displayData.map((record) => (
                            <tr key={record.case_number} className="hover:bg-white/[0.02] transition-colors">
                                <td className="px-6 py-4 align-top">
                                    <div className="font-medium text-neutral-200 mb-1">{record.job_title}</div>
                                    <div className="text-neutral-500 text-xs flex items-center gap-2">
                                        {record.worksite_city}, {record.worksite_state}
                                        • {format(new Date(record.decision_date || Date.now()), 'MMM d, yyyy')}
                                    </div>
                                    <div className="text-neutral-600 text-[10px] font-mono mt-1">{record.visa_class}</div>
                                </td>
                                <td className="px-6 py-4 align-top">
                                    <div className="font-medium text-neutral-300 flex items-center gap-2 group">
                                        {record.employer_name}
                                        <a
                                            href={`https://www.google.com/search?q=${encodeURIComponent(`${record.employer_name} "${record.job_title}" careers or jobs`)}&tbs=qdr:y,sbd:1`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="opacity-0 group-hover:opacity-100 transition-opacity text-indigo-400 hover:text-indigo-300"
                                            title={`Search for ${record.job_title} at ${record.employer_name}`}
                                        >
                                            <ExternalLink className="w-3.5 h-3.5" />
                                        </a>
                                    </div>
                                    {record.end_client_name && (
                                        <div className="text-emerald-400/80 text-xs mt-1">
                                            ↳ Client: {record.end_client_name}
                                        </div>
                                    )}
                                    <div className="flex flex-wrap gap-1.5 mt-2">
                                        {record.employer_lca_count !== undefined && getScorecardBadge(record.employer_lca_count)}
                                        {getCapExemptBadge(record.is_cap_exempt)}
                                        {getHireBadge(record)}
                                        {getVendorPlacementBadge(record)}
                                        {getTrustBadges(record)}
                                    </div>
                                </td>
                                <td className="px-6 py-4 align-top">
                                    <div className="text-white font-mono text-xs mb-1">
                                        ${record.wage_rate_of_pay_from?.toLocaleString()}
                                    </div>
                                    <div className="text-neutral-500 text-[10px] uppercase font-mono tracking-widest mb-2">
                                        Prevailing: ${record.prevailing_wage?.toLocaleString()}
                                    </div>
                                    {!record.is_cap_exempt && record.prevailing_wage && getLotteryOddsBadge(record.prevailing_wage)}
                                </td>
                                <td className="px-6 py-4 align-top text-right space-x-2">
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="bg-white/5 border-white/10 hover:bg-white/10 hover:text-white rounded-lg h-8 px-3"
                                        onClick={() => handleSaveLead(record)}
                                    >
                                        <BookmarkPlus className="w-3.5 h-3.5 mr-1.5" /> Save
                                    </Button>
                                    {record.poc_email && (
                                        <Button
                                            size="sm"
                                            className="bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 hover:bg-indigo-500/20 hover:text-indigo-300 rounded-lg h-8 px-3"
                                            onClick={() => window.location.href = generateMailto(record)}
                                        >
                                            <Send className="w-3.5 h-3.5 mr-1.5" /> Outreach
                                        </Button>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {/* Load More Footer */}
            {!loading && (hasMore || loadingMore) && (
                <div className="flex justify-center pt-4 pb-2">
                    <Button
                        onClick={handleLoadMore}
                        disabled={loadingMore}
                        className="px-6 py-2 rounded-xl bg-white/5 border border-white/10 text-neutral-300 hover:bg-white/10 hover:text-white transition-all text-sm"
                    >
                        {loadingMore ? (
                            <><Loader2 className="w-4 h-4 animate-spin mr-2" /> Loading more jobs...</>
                        ) : (
                            `Load More (showing ${displayData.length} of ${data.length} jobs)`
                        )}
                    </Button>
                </div>
            )}
            {!loading && !hasMore && data.length > 0 && (
                <p className="text-center text-xs text-neutral-600 py-3">All {data.length} matching jobs loaded — showing {displayData.length} after filters.</p>
            )}
        </div>
    );
}
