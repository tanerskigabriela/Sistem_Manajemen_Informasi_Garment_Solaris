import { useState, type ReactNode } from 'react';
import { Card, PageHeader } from '../../components/ui';

export interface SmbdTabItem {
  id: string;
  label: string;
  content?: ReactNode;
}

export interface SmbdTabsPageProps {
  title: string;
  description?: string;
  tabs: SmbdTabItem[];
  defaultTab?: string;
}

export function SmbdTabsPage({
  title,
  description,
  tabs,
  defaultTab,
}: SmbdTabsPageProps) {
  const [activeId, setActiveId] = useState<string>(
    defaultTab ?? tabs[0]?.id ?? '',
  );
  const activeTab = tabs.find((t) => t.id === activeId) ?? tabs[0];

  return (
    <div className="space-y-4">
      <PageHeader title={title} subtitle={description} />

      {tabs.length > 0 && (
        <div className="flex flex-wrap border-b border-line bg-surface">
          {tabs.map((tab) => {
            const isActive = tab.id === activeTab?.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveId(tab.id)}
                className={[
                  'px-4 py-2.5 text-[13px] font-semibold transition-colors cursor-pointer rounded-none border-b-2 -mb-px',
                  isActive
                    ? 'border-brand text-ink bg-strip'
                    : 'border-transparent text-ink-muted hover:text-ink hover:bg-strip/50',
                ].join(' ')}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      <div>
        {activeTab?.content ?? (
          <Card>
            <p className="py-8 text-center text-sm text-ink-muted">
              Belum tersedia.
            </p>
          </Card>
        )}
      </div>
    </div>
  );
}
