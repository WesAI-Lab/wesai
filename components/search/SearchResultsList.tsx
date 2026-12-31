import React from 'react';
import clsx from 'clsx';
import {
  Archive,
  ArrowRight,
  Brain,
  Folder,
  FolderOpen,
  Hash,
  LayoutTemplate,
  MessageSquare,
  Pin,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { SKILL_CATEGORY_LABELS } from '../../data/skills';
import SearchResultRow from './SearchResultRow';
import type {
  FilterType,
  SearchResultItem,
  SearchResultsSnapshot,
} from './types';

interface SearchResultsListProps {
  results: SearchResultsSnapshot;
  effectiveFilter: FilterType;
  activeTagFilter: string | null;
  hasRawQuery: boolean;
  hasSearchOrFilter: boolean;
  activeIndex: number;
  flatItemCount: number;
  setItemRef: (flatIdx: number, el: HTMLElement | null) => void;
  onHighlight: (flatIdx: number) => void;
  onActivateItem: (item: SearchResultItem) => void;
  onApplyTagFilter: (tag: string) => void;
  onOpenProjectFolder: (projectId: string) => void;
  onClearFilters: () => void;
}

const SectionHeader: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
    {children}
  </div>
);

const SearchResultsList: React.FC<SearchResultsListProps> = React.memo(
  ({
    results,
    effectiveFilter,
    activeTagFilter,
    hasRawQuery,
    hasSearchOrFilter,
    activeIndex,
    flatItemCount,
    setItemRef,
    onHighlight,
    onActivateItem,
    onApplyTagFilter,
    onOpenProjectFolder,
    onClearFilters,
  }) => {
    let cursor = 0;
    const actionsOffset = cursor;
    cursor += results.actions.length;
    const tagsOffset = cursor;
    cursor += results.tags.length;
    const sessionsOffset = cursor;
    cursor += results.sessions.length;
    const artifactsOffset = cursor;
    cursor += results.artifacts.length;
    const templatesOffset = cursor;
    cursor += results.templates.length;
    const skillsOffset = cursor;
    cursor += results.skills.length;
    const projectsOffset = cursor;
    cursor += results.projects.length;
    const memoriesOffset = cursor;

    return (
      <div
        id="global-search-listbox"
        role="listbox"
        aria-label="Search and command results"
        className="max-h-[min(68dvh,500px)] sm:max-h-[min(58dvh,520px)] overflow-y-auto p-3 space-y-4 custom-scrollbar bg-white dark:bg-[#0b0b0e]"
      >
        {/* Quick Actions */}
        {results.actions.length > 0 && (
          <div>
            <SectionHeader>Quick Actions</SectionHeader>
            <div className="space-y-1 mt-1">
              {results.actions.map((action, idx) => {
                const flatIdx = actionsOffset + idx;
                return (
                  <SearchResultRow
                    key={action.id}
                    id={`global-search-action-${action.id}`}
                    flatIdx={flatIdx}
                    isHighlighted={activeIndex === flatIdx}
                    tone="neutral"
                    icon={action.icon}
                    trailingIcon={ArrowRight}
                    onHighlight={onHighlight}
                    onSelect={() =>
                      onActivateItem({ kind: 'action', id: `action-${action.id}`, action })
                    }
                    setItemRef={setItemRef}
                  >
                    <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {action.label}
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {action.description}
                    </p>
                  </SearchResultRow>
                );
              })}
            </div>
          </div>
        )}

        {/* Tags / Related Tags Section */}
        {results.tags.length > 0 && (
          <div>
            <SectionHeader>
              {activeTagFilter
                ? `Related Tags (${results.tags.length})`
                : hasRawQuery
                  ? `Matching Tags (${results.tags.length})`
                  : `Tags (${results.tags.length})`}
            </SectionHeader>
            <div className="flex flex-wrap gap-1.5 px-3 pt-1">
              {results.tags.map((entry, idx) => {
                const flatIdx = tagsOffset + idx;
                const isHighlighted = activeIndex === flatIdx;
                return (
                  <button
                    key={entry.tag}
                    id={`global-search-tag-${entry.tag}`}
                    ref={(el) => setItemRef(flatIdx, el)}
                    type="button"
                    role="option"
                    aria-selected={isHighlighted}
                    onMouseEnter={() => onHighlight(flatIdx)}
                    onClick={() => onApplyTagFilter(entry.tag)}
                    title={`Filter by #${entry.tag} (${entry.count} items)`}
                    className={clsx(
                      'inline-flex items-center gap-1 min-h-[34px] sm:min-h-0 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors',
                      isHighlighted
                        ? 'bg-primary/20 border-primary/50 text-accent-ink ring-1 ring-primary/40'
                        : 'bg-zinc-50 dark:bg-white/[0.04] border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-primary/10 hover:border-primary/30 hover:text-accent-ink'
                    )}
                  >
                    <Hash size={11} className="shrink-0 opacity-75" aria-hidden="true" />
                    <span className="truncate max-w-[160px]">{entry.tag}</span>
                    <span className="text-[10px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                      {entry.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Sessions */}
        {(effectiveFilter === 'all' || effectiveFilter === 'sessions') &&
          results.sessions.length > 0 && (
            <div>
              <SectionHeader>
                {hasSearchOrFilter
                  ? `Conversations (${results.totalMatchedSessions})`
                  : `Recent Conversations (${results.sessions.length})`}
              </SectionHeader>
              <div className="space-y-1 mt-1">
                {results.sessions.map((match, idx) => {
                  const { session, visibleBadges, overflowCount, matchedTagSet, snippet } = match;
                  const flatIdx = sessionsOffset + idx;
                  return (
                    <SearchResultRow
                      key={session.id}
                      id={`global-search-session-${session.id}`}
                      flatIdx={flatIdx}
                      isHighlighted={activeIndex === flatIdx}
                      tone="primary"
                      icon={MessageSquare}
                      trailingIcon={ArrowRight}
                      relaxed
                      onHighlight={onHighlight}
                      onSelect={() =>
                        onActivateItem({ kind: 'session', id: `session-${session.id}`, session })
                      }
                      setItemRef={setItemRef}
                    >
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        {session.pinned && (
                          <Pin
                            size={11}
                            className="shrink-0 text-accent-ink rotate-45"
                            aria-label="Pinned"
                          />
                        )}
                        {session.archived && (
                          <Archive
                            size={11}
                            className="shrink-0 text-zinc-400"
                            aria-label="Archived"
                          />
                        )}
                        <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {session.title}
                        </p>
                        {visibleBadges.map((tag) => {
                          const isMatch = matchedTagSet.has(tag);
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onApplyTagFilter(tag);
                              }}
                              aria-label={`Filter by tag ${tag}`}
                              className={clsx(
                                'shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded transition-colors border',
                                isMatch
                                  ? 'text-accent-ink bg-primary/15 border-primary/35 hover:bg-primary/25'
                                  : 'text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-white/[0.06] border-transparent hover:border-primary/30 hover:text-accent-ink'
                              )}
                            >
                              #{tag}
                            </button>
                          );
                        })}
                        {overflowCount > 0 && (
                          <span className="shrink-0 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                            +{overflowCount}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                        {snippet}
                      </p>
                    </SearchResultRow>
                  );
                })}
              </div>
            </div>
          )}

        {/* Artifacts */}
        {(effectiveFilter === 'all' || effectiveFilter === 'artifacts') &&
          results.artifacts.length > 0 && (
            <div>
              <SectionHeader>Artifacts ({results.totalMatchedArtifacts})</SectionHeader>
              <div className="space-y-1 mt-1">
                {results.artifacts.map((artifact, idx) => {
                  const flatIdx = artifactsOffset + idx;
                  return (
                    <SearchResultRow
                      key={artifact.id}
                      id={`global-search-artifact-${artifact.id}`}
                      flatIdx={flatIdx}
                      isHighlighted={activeIndex === flatIdx}
                      tone="sky"
                      icon={FolderOpen}
                      trailingIcon={ArrowRight}
                      onHighlight={onHighlight}
                      onSelect={() =>
                        onActivateItem({
                          kind: 'artifact',
                          id: `artifact-${artifact.id}`,
                          artifact,
                        })
                      }
                      setItemRef={setItemRef}
                    >
                      <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {artifact.title}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {artifact.kind.toUpperCase()}
                        {artifact.fileName ? ` · ${artifact.fileName}` : ''} ·{' '}
                        {'isPrivateSaved' in artifact && artifact.isPrivateSaved
                          ? 'Saved Private'
                          : artifact.sessionTitle}
                      </p>
                    </SearchResultRow>
                  );
                })}
              </div>
            </div>
          )}

        {/* Templates */}
        {(effectiveFilter === 'all' || effectiveFilter === 'templates') &&
          results.templates.length > 0 && (
            <div>
              <SectionHeader>Templates ({results.totalMatchedTemplates})</SectionHeader>
              <div className="space-y-1 mt-1">
                {results.templates.map((template, idx) => {
                  const flatIdx = templatesOffset + idx;
                  const sourceLabel =
                    template.source === 'builtin'
                      ? 'Built-in'
                      : template.source === 'mine'
                        ? 'My Template'
                        : 'Community';
                  return (
                    <SearchResultRow
                      key={`${template.source}-${template.id}`}
                      id={`global-search-template-${template.id}`}
                      flatIdx={flatIdx}
                      isHighlighted={activeIndex === flatIdx}
                      tone="emerald"
                      icon={LayoutTemplate}
                      trailingIcon={Sparkles}
                      trailingIconSize={13}
                      onHighlight={onHighlight}
                      onSelect={() =>
                        onActivateItem({
                          kind: 'template',
                          id: `template-${template.id}`,
                          template,
                        })
                      }
                      setItemRef={setItemRef}
                    >
                      <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {template.title}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {template.categoryLabel} · {sourceLabel} · {template.fileName}
                        {template.source === 'community' && template.creatorName
                          ? ` · by ${template.creatorName}`
                          : ''}
                      </p>
                    </SearchResultRow>
                  );
                })}
              </div>
            </div>
          )}

        {/* Skills */}
        {(effectiveFilter === 'all' || effectiveFilter === 'skills') &&
          results.skills.length > 0 && (
            <div>
              <SectionHeader>Skills ({results.totalMatchedSkills})</SectionHeader>
              <div className="space-y-1 mt-1">
                {results.skills.map((entry, idx) => {
                  const flatIdx = skillsOffset + idx;
                  const catLabel = SKILL_CATEGORY_LABELS[entry.skill.category] || entry.skill.category;
                  return (
                    <SearchResultRow
                      key={entry.id}
                      id={`global-search-skill-${entry.id}`}
                      flatIdx={flatIdx}
                      isHighlighted={activeIndex === flatIdx}
                      tone="violet"
                      icon={Wrench}
                      trailingIcon={ArrowRight}
                      onHighlight={onHighlight}
                      onSelect={() =>
                        onActivateItem({
                          kind: 'skill',
                          id: `skill-${entry.id}`,
                          skill: entry.skill,
                          isCustom: entry.isCustom,
                        })
                      }
                      setItemRef={setItemRef}
                    >
                      <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {entry.name}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {catLabel} · {entry.isCustom ? 'Custom' : 'Template'}
                        {entry.description ? ` · ${entry.description}` : ''}
                      </p>
                    </SearchResultRow>
                  );
                })}
              </div>
            </div>
          )}

        {/* Projects */}
        {(effectiveFilter === 'all' || effectiveFilter === 'projects') &&
          results.projects.length > 0 && (
            <div>
              <SectionHeader>Projects ({results.totalMatchedProjects})</SectionHeader>
              <div className="space-y-1 mt-1">
                {results.projects.map((project, idx) => {
                  const flatIdx = projectsOffset + idx;
                  return (
                    <SearchResultRow
                      key={project.id}
                      id={`global-search-project-${project.id}`}
                      flatIdx={flatIdx}
                      isHighlighted={activeIndex === flatIdx}
                      tone="amber"
                      icon={Folder}
                      trailingIcon={ArrowRight}
                      onHighlight={onHighlight}
                      onSelect={() =>
                        onActivateItem({ kind: 'project', id: `project-${project.id}`, project })
                      }
                      setItemRef={setItemRef}
                      leadingAccessory={
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenProjectFolder(project.id);
                          }}
                          className="px-2 py-1 rounded-md text-[10px] font-medium border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-white/10 transition-colors"
                        >
                          Folder
                        </button>
                      }
                    >
                      <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                        {project.name}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {project.description
                          ? `${project.description} · Start chat`
                          : `Start new chat in ${project.name}`}
                      </p>
                    </SearchResultRow>
                  );
                })}
              </div>
            </div>
          )}

        {/* Memories */}
        {(effectiveFilter === 'all' || effectiveFilter === 'memories') &&
          results.memories.length > 0 && (
            <div>
              <SectionHeader>Saved Memories ({results.totalMatchedMemories})</SectionHeader>
              <div className="space-y-1 mt-1">
                {results.memories.map(({ entry: mem, cleanTag, contextTags }, memIdx) => {
                  const flatIdx = memoriesOffset + memIdx;
                  return (
                    <SearchResultRow
                      key={mem.id}
                      id={`global-search-memory-${mem.id}`}
                      flatIdx={flatIdx}
                      isHighlighted={activeIndex === flatIdx}
                      tone="cyan"
                      icon={Brain}
                      trailingIcon={ArrowRight}
                      relaxed
                      onHighlight={onHighlight}
                      onSelect={() =>
                        onActivateItem({
                          kind: 'memory',
                          id: `memory-${mem.id}`,
                          content: mem.content,
                          source: mem.source,
                          tag: mem.tag,
                        })
                      }
                      setItemRef={setItemRef}
                    >
                      <p className="text-xs text-zinc-900 dark:text-zinc-100 truncate">
                        {mem.content}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                        {cleanTag && (
                          <span className="text-[10px] font-medium text-cyan-700 dark:text-cyan-400 bg-cyan-500/10 px-1.5 py-0.5 rounded">
                            {cleanTag}
                          </span>
                        )}
                        <span className="text-[10px] text-zinc-500 uppercase font-medium">
                          {mem.source}
                        </span>
                        {contextTags.map((cTag) => (
                          <button
                            key={cTag}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onApplyTagFilter(cTag);
                            }}
                            aria-label={`Filter by tag ${cTag}`}
                            className="shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded border text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-white/[0.06] border-transparent hover:border-primary/30 hover:text-accent-ink transition-colors"
                          >
                            #{cTag}
                          </button>
                        ))}
                      </div>
                    </SearchResultRow>
                  );
                })}
              </div>
            </div>
          )}

        {/* Empty State */}
        {flatItemCount === 0 && (
          <div className="py-12 px-4 text-center">
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              No matching items found.
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Try another keyword, clear filters, or type &gt; to browse quick actions.
            </p>
            {hasSearchOrFilter && (
              <button
                type="button"
                onClick={onClearFilters}
                className="mt-3 text-xs font-semibold text-accent-ink hover:underline underline-offset-2"
              >
                Reset filters
              </button>
            )}
          </div>
        )}
      </div>
    );
  }
);

SearchResultsList.displayName = 'SearchResultsList';

export default SearchResultsList;
