"use client";

import { useState } from 'react';
import { LayoutList, Zap } from 'lucide-react';
import { LiveLeads } from './LiveLeads';

export function DashboardTabs({ children }: { children: React.ReactNode }) {
    const [activeTab, setActiveTab] = useState<'lca' | 'leads'>('lca');

    return (
        <div className="w-full flex flex-col h-[600px] mt-8 relative z-10 mb-8">
            {/* Tab Navigation */}
            <div className="flex items-center space-x-1 border-b border-white/10 mb-6 pb-2 px-1">
                <button
                    onClick={() => setActiveTab('lca')}
                    className={`flex items-center space-x-2 px-4 py-2.5 rounded-t-lg transition-all duration-200 border-b-2 font-medium text-sm
            ${activeTab === 'lca'
                            ? 'border-indigo-500 text-white bg-white/[0.03]'
                            : 'border-transparent text-neutral-400 hover:text-neutral-200 hover:bg-white/[0.01]'
                        }`}
                >
                    <LayoutList className="w-4 h-4" />
                    <span>LCA Database</span>
                </button>

                <button
                    onClick={() => setActiveTab('leads')}
                    className={`flex items-center space-x-2 px-4 py-2.5 rounded-t-lg transition-all duration-200 border-b-2 font-medium text-sm
            ${activeTab === 'leads'
                            ? 'border-indigo-500 text-white bg-white/[0.03]'
                            : 'border-transparent text-neutral-400 hover:text-neutral-200 hover:bg-white/[0.01]'
                        }`}
                >
                    <Zap className="w-4 h-4" />
                    <span>Live Leads</span>
                    <span className="ml-2 flex h-2 w-2 rounded-full bg-green-500 animate-pulse"></span>
                </button>
            </div>

            {/* Tab Content */}
            <div className="flex-1 w-full overflow-hidden">
                {activeTab === 'lca' && (
                    <div className="h-full w-full">
                        {children}
                    </div>
                )}
                {activeTab === 'leads' && (
                    <div className="h-full w-full overflow-y-auto pr-2 custom-scrollbar">
                        <LiveLeads />
                    </div>
                )}
            </div>
        </div>
    );
}
