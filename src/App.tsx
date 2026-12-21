import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  PublicInsideDataset,
  UserState,
  UserProfile,
  UserQualification,
  CertificateMaster,
  ChecklistItem,
} from './types/schema';
import {
  dataAdapter,
  type DataMode,
  loadThemePreference,
  saveThemePreference,
} from './data/adapter';
import { buildInstitutionViews } from './lib/analytics';
import { evaluateAllLatestPostings } from './lib/matching';
import { applyLiveSyncResultToDataset, type LiveSyncResponse } from './lib/liveSync';
import { AppShell, type NavRoute } from './components/layout/AppShell';
import { DashboardView } from './components/views/DashboardView';
import { InstitutionsView } from './components/views/InstitutionsView';
import { InstitutionDetailView } from './components/views/InstitutionDetailView';
import { CompareView } from './components/views/CompareView';
import { RadarView } from './components/views/RadarView';
import { SpecMatchingView } from './components/views/SpecMatchingView';
import { CertRoiView } from './components/views/CertRoiView';
import { RoadmapView } from './components/views/RoadmapView';
import { PatternsView } from './components/views/PatternsView';
import { AiConsultantView } from './components/views/AiConsultantView';
import { MyPageView } from './components/views/MyPageView';
import { AdminView } from './components/views/AdminView';

export default function App() {
  const [dataMode, setDataMode] = useState<DataMode>(() => dataAdapter.loadDataMode());
  const [dataset, setDataset] = useState<PublicInsideDataset>(() =>
    dataAdapter.loadDataset(dataAdapter.loadDataMode())
  );
  const datasetRef = useRef(dataset);
  useEffect(() => {
    datasetRef.current = dataset;
  }, [dataset]);
  const [userState, setUserState] = useState<UserState>(() => dataAdapter.loadUserState());
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadThemePreference());

  const [activeRoute, setActiveRoute] = useState<NavRoute>('dashboard');
  const [selectedInstId, setSelectedInstId] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');

  // Persist active dataset strictly inside its own LIVE / DEMO bucket
  useEffect(() => {
    if (dataset.mode === dataMode) {
      dataAdapter.saveDataset(dataMode, dataset);
    }
  }, [dataset, dataMode]);

  useEffect(() => {
    dataAdapter.saveUserState(userState);
  }, [userState]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveThemePreference(theme);
  }, [theme]);

  // Strict LIVE <-> DEMO switch: never mixes institutions or statistics
  const handleSwitchMode = (nextMode: DataMode) => {
    if (nextMode === dataMode) return;
    dataAdapter.saveDataMode(nextMode);
    const nextDataset = dataAdapter.loadDataset(nextMode);
    setDataMode(nextMode);
    setDataset(nextDataset);
    setSelectedInstId(null);
    // Clean compareIds that do not exist in the newly loaded dataset
    const validIds = new Set(nextDataset.institutions.map((i) => i.id));
    setUserState((prev) => ({
      ...prev,
      compareIds: prev.compareIds.filter((id) => validIds.has(id)),
    }));
  };

  const views = useMemo(() => buildInstitutionViews(dataset), [dataset]);

  const matchResults = useMemo(
    () =>
      evaluateAllLatestPostings(dataset, userState.profile, userState.qualifications, {
        includeClosed: false,
      }),
    [dataset, userState.profile, userState.qualifications]
  );

  const bookmarkedInstIds = useMemo(
    () =>
      new Set(
        userState.bookmarks
          .filter((b) => b.targetType === 'institution')
          .map((b) => b.targetId)
      ),
    [userState.bookmarks]
  );

  const bookmarkedPostingIds = useMemo(
    () =>
      new Set(
        userState.bookmarks
          .filter((b) => b.targetType === 'posting')
          .map((b) => b.targetId)
      ),
    [userState.bookmarks]
  );

  const compareInstitutions = useMemo(
    () =>
      userState.compareIds
        .map((id) => dataset.institutions.find((inst) => inst.id === id))
        .filter((x): x is NonNullable<typeof x> => Boolean(x)),
    [userState.compareIds, dataset.institutions]
  );

  const selectedView = useMemo(
    () => views.find((v) => v.institution.id === selectedInstId) ?? views[0],
    [views, selectedInstId]
  );

  const recordSearch = (query: string, source: 'search' | 'ai' = 'search') => {
    const clean = query.trim();
    if (!clean) return;
    setUserState((prev) => ({
      ...prev,
      searchHistory: [
        {
          id: `sh-${Date.now()}`,
          query: clean,
          source,
          createdAt: new Date().toISOString().slice(0, 10),
        },
        ...prev.searchHistory.filter((item) => item.query !== clean),
      ].slice(0, 20),
    }));
  };

  const handleGlobalSearchSubmit = () => {
    if (globalSearch.trim()) {
      recordSearch(globalSearch, 'search');
    }
    setActiveRoute('institutions');
  };

  const handleSelectInstitution = (id: string) => {
    setSelectedInstId(id);
    setActiveRoute('detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleBookmarkInst = (id: string) => {
    setUserState((prev) => {
      const exists = prev.bookmarks.some(
        (b) => b.targetType === 'institution' && b.targetId === id
      );
      return {
        ...prev,
        bookmarks: exists
          ? prev.bookmarks.filter((b) => !(b.targetType === 'institution' && b.targetId === id))
          : [
              ...prev.bookmarks,
              {
                id: `bm-${Date.now()}`,
                userId: prev.profile.id,
                targetType: 'institution',
                targetId: id,
                createdAt: new Date().toISOString().slice(0, 10),
              },
            ],
      };
    });
  };

  const handleToggleBookmarkPosting = (id: string) => {
    setUserState((prev) => {
      const exists = prev.bookmarks.some(
        (b) => b.targetType === 'posting' && b.targetId === id
      );
      return {
        ...prev,
        bookmarks: exists
          ? prev.bookmarks.filter((b) => !(b.targetType === 'posting' && b.targetId === id))
          : [
              ...prev.bookmarks,
              {
                id: `bm-${Date.now()}`,
                userId: prev.profile.id,
                targetType: 'posting',
                targetId: id,
                createdAt: new Date().toISOString().slice(0, 10),
              },
            ],
      };
    });
  };

  const handleToggleCompare = (id: string) => {
    setUserState((prev) => {
      if (prev.compareIds.includes(id)) {
        return { ...prev, compareIds: prev.compareIds.filter((x) => x !== id) };
      }
      if (prev.compareIds.length >= 4) return prev;
      return { ...prev, compareIds: [...prev.compareIds, id] };
    });
  };

  const handleClearCompare = () => {
    setUserState((prev) => ({ ...prev, compareIds: [] }));
  };

  const handleAddApplication = (
    institutionId: string,
    postingId: string,
    title: string,
    deadline: string
  ) => {
    setUserState((prev) => {
      if (prev.applications.some((a) => a.postingId === postingId)) {
        return prev;
      }
      return {
        ...prev,
        applications: [
          {
            id: `app-${Date.now()}`,
            userId: prev.profile.id,
            institutionId,
            postingId,
            title,
            status: '지원예정',
            appliedDate: new Date().toISOString().slice(0, 10),
            deadlineDate: deadline,
            memo: '채용 레이더에서 추가됨',
          },
          ...prev.applications,
        ],
      };
    });
    setActiveRoute('mypage');
  };

  const handleAddChecklistItems = (items: Omit<ChecklistItem, 'id' | 'done'>[]) => {
    const baseTs = Date.now();
    setUserState((prev) => ({
      ...prev,
      checklist: [
        ...items.map((item, idx) => ({
          ...item,
          id: `chk-${baseTs}-${idx}`,
          done: false,
        })),
        ...prev.checklist,
      ],
    }));
  };

  const handleSaveSpec = (profile: UserProfile, qualifications: UserQualification) => {
    setUserState((prev) => ({ ...prev, profile, qualifications }));
  };

  const handleAddCertificateMaster = (cert: CertificateMaster) => {
    setDataset((prev) => ({
      ...prev,
      certificates: [...prev.certificates, cert],
    }));
  };

  const handleApplyLiveSyncResult = (institutionId: string, result: LiveSyncResponse) => {
    const applied = applyLiveSyncResultToDataset(datasetRef.current, institutionId, result);
    datasetRef.current = applied.dataset;
    setDataset(applied.dataset);
    return {
      addedCount: applied.addedCount,
      updatedCount: applied.updatedCount,
      replacedPlaceholder: applied.replacedPlaceholder,
    };
  };

  const handleResetActiveDataset = () => {
    const fresh = dataAdapter.resetDataset(dataMode);
    datasetRef.current = fresh;
    setDataset(fresh);
  };

  const handleClearAllUserData = () => {
    const cleared = dataAdapter.clearAllUserData();
    setUserState(cleared);
  };

  return (
    <AppShell
      activeRoute={activeRoute}
      onNavigate={(route) => {
        setActiveRoute(route);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }}
      globalSearch={globalSearch}
      onGlobalSearchChange={setGlobalSearch}
      onGlobalSearchSubmit={handleGlobalSearchSubmit}
      theme={theme}
      onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      compareInstitutions={compareInstitutions}
      onRemoveCompare={handleToggleCompare}
      onClearCompare={handleClearCompare}
      bookmarkCount={userState.bookmarks.length}
    >
      {activeRoute === 'dashboard' && (
        <DashboardView
          dataset={dataset}
          views={views}
          userState={userState}
          matchResults={matchResults}
          globalSearch={globalSearch}
          dataMode={dataMode}
          onSwitchMode={handleSwitchMode}
          onGlobalSearchChange={setGlobalSearch}
          onGlobalSearchSubmit={handleGlobalSearchSubmit}
          onSelectInstitution={handleSelectInstitution}
          onToggleBookmarkInst={handleToggleBookmarkInst}
          onNavigate={setActiveRoute}
        />
      )}

      {activeRoute === 'institutions' && (
        <InstitutionsView
          key={`${dataMode}-${globalSearch}`}
          dataset={dataset}
          views={views}
          initialSearch={globalSearch}
          bookmarkedInstIds={bookmarkedInstIds}
          compareIds={userState.compareIds}
          onSelectInstitution={handleSelectInstitution}
          onToggleBookmark={handleToggleBookmarkInst}
          onToggleCompare={handleToggleCompare}
          onRecordSearch={(q) => recordSearch(q, 'search')}
        />
      )}

      {activeRoute === 'detail' && selectedView && (
        <InstitutionDetailView
          dataset={dataset}
          view={selectedView}
          allViews={views}
          userState={userState}
          isBookmarked={bookmarkedInstIds.has(selectedView.institution.id)}
          isCompared={userState.compareIds.includes(selectedView.institution.id)}
          compareDisabled={userState.compareIds.length >= 4}
          onBack={() => setActiveRoute('institutions')}
          onSelectInstitution={handleSelectInstitution}
          onToggleBookmark={() => handleToggleBookmarkInst(selectedView.institution.id)}
          onToggleCompare={() => handleToggleCompare(selectedView.institution.id)}
          onApplyLiveSyncResult={handleApplyLiveSyncResult}
          onAddApplication={handleAddApplication}
        />
      )}

      {activeRoute === 'compare' && (
        <CompareView
          views={views}
          compareIds={userState.compareIds}
          onToggleCompare={handleToggleCompare}
          onSelectInstitution={handleSelectInstitution}
        />
      )}

      {activeRoute === 'radar' && (
        <RadarView
          dataset={dataset}
          views={views}
          userState={userState}
          bookmarkedInstIds={bookmarkedInstIds}
          bookmarkedPostingIds={bookmarkedPostingIds}
          onToggleBookmarkPosting={handleToggleBookmarkPosting}
          onSelectInstitution={handleSelectInstitution}
          onAddApplication={handleAddApplication}
          onApplyLiveSyncResult={handleApplyLiveSyncResult}
          onNavigateMyPage={() => setActiveRoute('mypage')}
        />
      )}

      {activeRoute === 'matching' && (
        <SpecMatchingView
          dataset={dataset}
          profile={userState.profile}
          qualifications={userState.qualifications}
          matchResults={matchResults}
          onSaveSpec={handleSaveSpec}
          onSelectInstitution={handleSelectInstitution}
        />
      )}

      {activeRoute === 'certificates' && (
        <CertRoiView
          dataset={dataset}
          profile={userState.profile}
          qualifications={userState.qualifications}
          onAddCertificateMaster={handleAddCertificateMaster}
        />
      )}

      {activeRoute === 'roadmap' && (
        <RoadmapView
          dataset={dataset}
          views={views}
          userState={userState}
          onAddChecklistItems={handleAddChecklistItems}
          onSelectInstitution={handleSelectInstitution}
        />
      )}

      {activeRoute === 'patterns' && (
        <PatternsView dataset={dataset} onSelectInstitution={handleSelectInstitution} />
      )}

      {activeRoute === 'ai' && (
        <AiConsultantView
          dataset={dataset}
          views={views}
          dataMode={dataMode}
          profile={userState.profile}
          qualifications={userState.qualifications}
          onSelectInstitution={handleSelectInstitution}
          onRecordSearch={(q) => recordSearch(q, 'ai')}
        />
      )}

      {activeRoute === 'mypage' && (
        <MyPageView
          dataset={dataset}
          views={views}
          userState={userState}
          onSelectInstitution={handleSelectInstitution}
          onNavigate={setActiveRoute}
          onToggleBookmarkInst={handleToggleBookmarkInst}
          onToggleBookmarkPosting={handleToggleBookmarkPosting}
          onUpdateUserState={setUserState}
          onApplyLiveSyncResult={handleApplyLiveSyncResult}
          onClearAllUserData={handleClearAllUserData}
        />
      )}

      {activeRoute === 'admin' && (
        <AdminView
          dataset={dataset}
          dataMode={dataMode}
          onSwitchMode={handleSwitchMode}
          onUpdateDataset={setDataset}
          onResetDemoData={handleResetActiveDataset}
        />
      )}
    </AppShell>
  );
}
