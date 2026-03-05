'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/utils/supabase/client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Loader2, Search, Send, BookmarkPlus, ExternalLink } from 'lucide-react';
import { format } from 'date-fns';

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
    employer_lca_count?: number; // Added for Sponsor Scorecard
};

export function LCATable() {
    const [data, setData] = useState<LCARecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedState, setSelectedState] = useState('');
    const [selectedVisa, setSelectedVisa] = useState('');
    const supabase = createClient();

    const US_STATES = [
        "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA", "HI", "ID",
        "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS",
        "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK",
        "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV",
        "WI", "WY"
    ];

    const VISA_CLASSES = ["H-1B", "E-3 Australian", "H-1B1 Singapore", "H-1B1 Chile"];

    useEffect(() => {
        // Initial fetch of recent approved LCAs
        const fetchInitialLogs = async () => {
            setLoading(true);
            let query = supabase
                .from('lca_records')
                .select('*')
                .eq('case_status', 'Certified');

            if (selectedState) query = query.eq('worksite_state', selectedState);
            if (selectedVisa) query = query.eq('visa_class', selectedVisa);

            const { data: records, error } = await query
                .order('decision_date', { ascending: false })
                .limit(50);

            if (!error && records) {
                setData(records);
            }
            setLoading(false);
        };

        fetchInitialLogs();
    }, []); // Run once on mount

    // Debounced Search
    useEffect(() => {
        const handler = setTimeout(async () => {
            setLoading(true);
            let query = supabase
                .from('lca_records')
                .select('*');

            if (searchTerm) {
                query = query.or(`job_title.ilike.%${searchTerm}%,employer_name.ilike.%${searchTerm}%,end_client_name.ilike.%${searchTerm}%`);
            }

            query = query.eq('case_status', 'Certified');

            if (selectedState) query = query.eq('worksite_state', selectedState);
            if (selectedVisa) query = query.eq('visa_class', selectedVisa);

            const { data: searchResults, error } = await query
                .order('decision_date', { ascending: false })
                .limit(50);

            if (!error && searchResults) {
                // H1-B Sponsor Scorecard: Calculate volume for each employer in results
                const uniqueEmployers = [...new Set(searchResults.map(r => r.employer_name))];

                const countsByEmployer: Record<string, number> = {};

                // Fetch counts in parallel for the unique employers
                await Promise.all(uniqueEmployers.map(async (empName) => {
                    const { count } = await supabase
                        .from('lca_records')
                        .select('*', { count: 'exact', head: true })
                        .eq('employer_name', empName);
                    countsByEmployer[empName] = count || 0;
                }));

                // Append counts
                const enrichedResults = searchResults.map(record => ({
                    ...record,
                    employer_lca_count: countsByEmployer[record.employer_name]
                }));

                setData(enrichedResults);
            }
            setLoading(false);
        }, 500); // 500ms debounce

        return () => clearTimeout(handler);
    }, [searchTerm, selectedState, selectedVisa]);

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

        // Optimistic UI could be added here, but simple insert for now
        const { error } = await supabase
            .from('saved_leads')
            .insert([{
                user_id: session.user.id,
                case_number: record.case_number
            }]);

        if (!error) {
            // Optional: Show a toast notification here
            console.log("Lead saved successfully");
            // You might want to update local state to show it's saved (e.g., change bookmark icon)
        } else {
            console.error("Error saving lead:", error);
        }
    };

    const getScorecardBadge = (count: number = 0) => {
        if (count > 500) {
            return <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 mt-2">Volume Sponsor ({count.toLocaleString()})</span>;
        }
        if (count > 50) {
            return <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-blue-500/10 text-blue-400 border border-blue-500/20 mt-2">Active Sponsor ({count.toLocaleString()})</span>;
        }
        return <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-neutral-500/10 text-neutral-400 border border-white/10 mt-2">Rare Sponsor ({count.toLocaleString()})</span>;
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
                <div className="flex items-center gap-3 w-full md:w-auto">
                    <select
                        className="bg-white/[0.03] border border-white/10 text-white outline-none rounded-xl h-11 px-3 text-sm focus:border-indigo-500/50 focus:ring-1 focus:ring-indigo-500/50 cursor-pointer appearance-none min-w-[120px]"
                        value={selectedState}
                        onChange={(e) => setSelectedState(e.target.value)}
                    >
                        <option value="" className="bg-neutral-900">All States</option>
                        {US_STATES.map(state => (
                            <option key={state} value={state} className="bg-neutral-900">{state}</option>
                        ))}
                    </select>

                    <select
                        className="bg-white/[0.03] border border-white/10 text-white outline-none rounded-xl h-11 px-3 text-sm focus:border-indigo-500/50 focus:ring-1 focus:ring-indigo-500/50 cursor-pointer appearance-none min-w-[140px]"
                        value={selectedVisa}
                        onChange={(e) => setSelectedVisa(e.target.value)}
                    >
                        <option value="" className="bg-neutral-900">All Visas</option>
                        {VISA_CLASSES.map(vc => (
                            <option key={vc} value={vc} className="bg-neutral-900">{vc}</option>
                        ))}
                    </select>
                </div>
            </div>

            <div className="flex-1 overflow-auto relative z-10 min-h-[400px]">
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
                            <th className="px-6 py-4 font-medium tracking-wider">Wage Data</th>
                            <th className="px-6 py-4 font-medium tracking-wider text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                        {data.length === 0 && !loading && (
                            <tr>
                                <td colSpan={4} className="px-6 py-12 text-center text-neutral-500">
                                    No records found matching your telemetry parameters.
                                </td>
                            </tr>
                        )}
                        {data.map((record) => (
                            <tr key={record.case_number} className="hover:bg-white/[0.02] transition-colors">
                                <td className="px-6 py-4 align-top">
                                    <div className="font-medium text-neutral-200 mb-1">{record.job_title}</div>
                                    <div className="text-neutral-500 text-xs flex items-center gap-2">
                                        {record.worksite_city}, {record.worksite_state}
                                        • {format(new Date(record.decision_date || Date.now()), 'MMM d, yyyy')}
                                    </div>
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
                                    {searchTerm && record.employer_lca_count !== undefined && getScorecardBadge(record.employer_lca_count)}
                                </td>
                                <td className="px-6 py-4 align-top">
                                    <div className="text-white font-mono text-xs mb-1">
                                        ${record.wage_rate_of_pay_from?.toLocaleString()}
                                    </div>
                                    <div className="text-neutral-500 text-[10px] uppercase font-mono tracking-widest">
                                        Prevailing: ${record.prevailing_wage?.toLocaleString()}
                                    </div>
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
        </div>
    );
}
