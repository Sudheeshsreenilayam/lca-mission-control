'use client';

import { useState, useEffect } from 'react';
import { createClient } from '@/utils/supabase/client';
import { Bookmark, X, Save, ExternalLink, Loader2, BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { motion, AnimatePresence } from 'framer-motion';

type SavedLead = {
    id: string;
    notes: string | null;
    created_at: string;
    lca_records: {
        case_number: string;
        job_title: string;
        employer_name: string;
        poc_email: string;
        wage_rate_of_pay_from: number;
        worksite_city: string;
        worksite_state: string;
    }
};

export function OutreachCRM() {
    const [isOpen, setIsOpen] = useState(false);
    const [leads, setLeads] = useState<SavedLead[]>([]);
    const [loading, setLoading] = useState(false);
    const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
    const [noteText, setNoteText] = useState('');

    const supabase = createClient();

    useEffect(() => {
        if (isOpen) {
            fetchLeads();
        }
    }, [isOpen]);

    const fetchLeads = async () => {
        setLoading(true);
        const { data: { session } } = await supabase.auth.getSession();

        if (session?.user) {
            // Query saved_leads and join with lca_records
            const { data, error } = await supabase
                .from('saved_leads')
                .select(`
                id,
                notes,
                created_at,
                lca_records (
                    case_number,
                    job_title,
                    employer_name,
                    poc_email,
                    wage_rate_of_pay_from,
                    worksite_city,
                    worksite_state
                )
            `)
                .eq('user_id', session.user.id)
                .order('created_at', { ascending: false });

            if (!error && data) {
                setLeads(data as unknown as SavedLead[]);
            }
        }
        setLoading(false);
    };

    const removeLead = async (id: string) => {
        await supabase.from('saved_leads').delete().eq('id', id);
        setLeads(leads.filter(lead => lead.id !== id));
    };

    const saveNote = async (id: string) => {
        await supabase.from('saved_leads').update({ notes: noteText }).eq('id', id);
        setLeads(leads.map(lead => lead.id === id ? { ...lead, notes: noteText } : lead));
        setEditingNoteId(null);
    };

    const startEditing = (lead: SavedLead) => {
        setNoteText(lead.notes || '');
        setEditingNoteId(lead.id);
    };

    const generateMailto = (lead: SavedLead) => {
        const lca = lead.lca_records;
        const subject = encodeURIComponent(`Application for ${lca.job_title} role at ${lca.employer_name}`);
        return `mailto:${lca.poc_email}?subject=${subject}`;
    };

    return (
        <>
            {/* Floating Trigger Button */}
            <button
                onClick={() => setIsOpen(true)}
                className="fixed bottom-8 right-8 z-40 bg-indigo-600 hover:bg-indigo-500 text-white rounded-full p-4 shadow-lg shadow-indigo-500/20 border border-white/10 transition-transform hover:scale-105 flex items-center gap-2 group"
            >
                <BookOpen className="w-5 h-5" />
                <span className="max-w-0 overflow-hidden whitespace-nowrap group-hover:max-w-xs transition-all duration-300 ease-in-out font-medium text-sm">
                    Open CRM {leads.length > 0 && `(${leads.length})`}
                </span>
            </button>

            {/* Slide-out Panel Overlay */}
            <AnimatePresence>
                {isOpen && (
                    <>
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setIsOpen(false)}
                            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50"
                        />

                        <motion.div
                            initial={{ x: '100%' }}
                            animate={{ x: 0 }}
                            exit={{ x: '100%' }}
                            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                            className="fixed top-0 right-0 bottom-0 w-full sm:w-[450px] bg-[#0A0A0A] border-l border-white/10 z-50 shadow-2xl flex flex-col"
                        >
                            {/* Header */}
                            <div className="p-6 border-b border-white/10 flex items-center justify-between bg-black/20">
                                <div className="flex items-center gap-3">
                                    <div className="p-2 bg-indigo-500/10 rounded-lg text-indigo-400 border border-indigo-500/20">
                                        <Bookmark className="w-5 h-5" />
                                    </div>
                                    <div>
                                        <h2 className="text-lg font-semibold text-white tracking-tight">Outreach CRM</h2>
                                        <p className="text-xs text-neutral-400">Manage saved LCA leads and outreach notes</p>
                                    </div>
                                </div>
                                <button onClick={() => setIsOpen(false)} className="p-2 text-neutral-500 hover:text-white rounded-lg hover:bg-white/5 transition-colors">
                                    <X className="w-5 h-5" />
                                </button>
                            </div>

                            {/* Leads List */}
                            <div className="flex-1 overflow-y-auto p-6 space-y-4">
                                {loading ? (
                                    <div className="flex flex-col items-center justify-center h-40 text-neutral-500">
                                        <Loader2 className="w-6 h-6 animate-spin mb-2" />
                                        <span className="text-sm">Loading telemetry...</span>
                                    </div>
                                ) : leads.length === 0 ? (
                                    <div className="flex flex-col items-center text-center p-8 bg-white/[0.02] rounded-2xl border border-white/5 border-dashed">
                                        <Bookmark className="w-10 h-10 text-neutral-600 mb-4" />
                                        <p className="text-neutral-400 font-medium">No saved leads yet.</p>
                                        <p className="text-xs text-neutral-500 mt-2">Bookmark high-match LCAs from the Command Center database to track them here.</p>
                                    </div>
                                ) : (
                                    leads.map((lead) => (
                                        <div key={lead.id} className="bg-white/[0.03] border border-white/10 rounded-2xl p-5 hover:bg-white/[0.04] transition-colors relative overflow-hidden group">

                                            <div className="flex justify-between items-start mb-2 relative z-10">
                                                <div>
                                                    <h4 className="text-white font-medium text-sm">{lead.lca_records.job_title}</h4>
                                                    <p className="text-indigo-400 text-xs font-medium">{lead.lca_records.employer_name}</p>
                                                </div>
                                                <div className="text-right">
                                                    <span className="text-xs font-mono text-emerald-400 bg-emerald-400/10 px-2 py-1 rounded">
                                                        ${lead.lca_records.wage_rate_of_pay_from.toLocaleString()}
                                                    </span>
                                                </div>
                                            </div>

                                            <p className="text-[10px] text-neutral-500 mb-4 uppercase tracking-wider relative z-10">
                                                {lead.lca_records.worksite_city}, {lead.lca_records.worksite_state}
                                            </p>

                                            {/* Notes Section */}
                                            <div className="bg-black/40 rounded-xl p-3 mb-4 border border-white/5 relative z-10">
                                                {editingNoteId === lead.id ? (
                                                    <div className="flex gap-2">
                                                        <Input
                                                            value={noteText}
                                                            onChange={(e) => setNoteText(e.target.value)}
                                                            placeholder="E.g., Sent email to recruiter on Tuesday..."
                                                            className="h-8 text-xs bg-black text-white border-white/10"
                                                        />
                                                        <Button size="sm" onClick={() => saveNote(lead.id)} className="h-8 px-2 bg-indigo-600 hover:bg-indigo-500">
                                                            <Save className="w-3 h-3" />
                                                        </Button>
                                                    </div>
                                                ) : (
                                                    <div
                                                        className="text-xs text-neutral-400 cursor-text min-h-[1.5rem]"
                                                        onClick={() => startEditing(lead)}
                                                    >
                                                        {lead.notes ? lead.notes : <span className="text-neutral-600 italic">Click to add workflow notes...</span>}
                                                    </div>
                                                )}
                                            </div>

                                            {/* Actions */}
                                            <div className="flex items-center justify-between border-t border-white/5 pt-3 relative z-10">
                                                <button
                                                    onClick={() => removeLead(lead.id)}
                                                    className="text-xs text-neutral-500 hover:text-red-400 transition-colors"
                                                >
                                                    Remove Lead
                                                </button>

                                                {lead.lca_records.poc_email && (
                                                    <a
                                                        href={generateMailto(lead)}
                                                        className="text-xs text-indigo-400 hover:text-indigo-300 font-medium flex items-center gap-1 bg-indigo-500/10 hover:bg-indigo-500/20 px-3 py-1.5 rounded-lg transition-colors"
                                                    >
                                                        Draft Email <ExternalLink className="w-3 h-3" />
                                                    </a>
                                                )}
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </motion.div>
                    </>
                )}
            </AnimatePresence>
        </>
    );
}
