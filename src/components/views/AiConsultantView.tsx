import React, { useMemo, useState } from 'react';
import { Send, Loader2, ArrowUpRight, AlertCircle } from 'lucide-react';
import type {
  PublicInsideDataset,
  InstitutionSummaryView,
  UserProfile,
  UserQualification,
} from '../../types/schema';
import { formatManwon } from '../../lib/analytics';
import { analyzeCertificateRoi } from '../../lib/matching';
import { sanitizeExternalUrl } from '../../lib/csv';

interface AiConsultResponse {
  summary: string;
  detectedFilters?: {
    regions?: string[];
    jobFamilies?: string[];
    noLanguageRequired?: boolean;
    certificatesMentioned?: string[];
    comparisonTargets?: string[];
    sortPreference?: string;
  };
  keyFindings: Array<{
    title: string;
    detail: string;
    institutionNames?: string[];
  }>;
  actionableAdvice: string[];
  referencedInstitutionNames?: string[];
  referencedInstitutionIds?: string[];
  referencedSources?: Array<{ label: string; url: string }>;
  dataDisclaimer: string;
}

interface AiMessage {
  id: string;
  question: string;
  createdAt: string;
  loading: boolean;
  error?: string;
  aiResult?: AiConsultResponse;
  model?: string;
  matchedViews: InstitutionSummaryView[];
}

interface AiConsultantViewProps {
  dataset: PublicInsideDataset;
  views: InstitutionSummaryView[];
  dataMode: 'LIVE' | 'DEMO';
  profile: UserProfile;
  qualifications: UserQualification;
  onSelectInstitution: (id: string) => void;
  onRecordSearch: (q: string) => void;
}

const LIVE_SAMPLE_QUESTIONS = [
  '대전에서 평균연봉과 신입 초임이 높은 기관을 비교해줘.',
  '원주 본사 공공기관 중 근속연수가 긴 곳을 정리해줘.',
  '경기 지역 공공기관의 평균연봉 순위를 알려줘.',
  '내 스펙에서 어떤 자격증을 추가하면 효율적인지 분석해줘.',
  '전산직 별도 급여나 경쟁률이 미공개인 항목을 구분해서 설명해줘.',
  '한국연구재단과 한국수자원공사를 비교해줘.',
];

const DEMO_SAMPLE_QUESTIONS = [
  '대전에서 전산직 신입을 채용한 기관 중 평균연봉이 높은 곳을 알려줘.',
  '토익 없이 지원 가능한 공공기관을 찾아줘.',
  '정보처리기사 하나만으로 지원 가능한 기관을 알려줘.',
  '내 스펙에서 어떤 자격증을 추가하면 가장 효율적인지 분석해줘.',
  '최근 5년간 전산직 채용이 꾸준한 기관을 찾아줘.',
  '한국미래에너지기술원(가상)과 한국공공재정정보원(가상)을 비교해줘.',
];

/**
 * Deterministic pre-filter so database evidence is ALWAYS calculated by code, never guessed by AI.
 */
function runDeterministicQuery(question: string, views: InstitutionSummaryView[]): InstitutionSummaryView[] {
  const q = question.toLowerCase();
  let matched = views.slice();

  const regionHits = ['대전', '세종', '경기', '원주'].filter((r) => q.includes(r));
  if (regionHits.length > 0) {
    matched = matched.filter((v) => regionHits.includes(v.hqLocation.region));
  }

  if (q.includes('토익 없이') || q.includes('어학 없이') || q.includes('어학 무관') || q.includes('토익 불요')) {
    matched = matched.filter((v) => !v.requiresLanguage && v.latestRequirement?.requiredLanguage !== null);
  }

  if (q.includes('정보처리기사 하나만') || q.includes('정처기만')) {
    matched = matched.filter((v) => {
      const req = v.latestRequirement;
      if (!req) return false;
      if (req.requiredCertificates.length === 0) return true;
      if (req.requiredCertificateMode === 'ANY') return req.requiredCertificates.includes('정보처리기사');
      return req.requiredCertificates.length === 1 && req.requiredCertificates[0] === '정보처리기사';
    });
  }

  const namedHits = views.filter((v) => {
    const cleanName = v.institution.name.replace('(가상)', '').toLowerCase();
    return q.includes(cleanName) || q.includes(v.institution.name.toLowerCase());
  });
  if (namedHits.length > 0) {
    return namedHits;
  }

  if (q.includes('꾸준') || q.includes('5년') || q.includes('빈도')) {
    return matched.sort((a, b) => b.hiringFrequencyYears - a.hiringFrequencyYears || b.recentHiresTotal - a.recentHiresTotal).slice(0, 8);
  }

  return matched.sort((a, b) => b.latestSalary.avgSalary - a.latestSalary.avgSalary).slice(0, 8);
}

export function AiConsultantView({
  dataset,
  views,
  dataMode,
  profile,
  qualifications,
  onSelectInstitution,
  onRecordSearch,
}: AiConsultantViewProps) {
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const sampleQuestions = dataMode === 'LIVE' ? LIVE_SAMPLE_QUESTIONS : DEMO_SAMPLE_QUESTIONS;

  const certRoiSummary = useMemo(
    () =>
      analyzeCertificateRoi(dataset, profile, qualifications)
        .filter((r) => !r.alreadyOwned)
        .slice(0, 6),
    [dataset, profile, qualifications]
  );

  const askQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question) return;

    const msgId = `ai-${Date.now()}`;
    const matchedViews = runDeterministicQuery(question, views);
    onRecordSearch(question);

    const newMsg: AiMessage = {
      id: msgId,
      question,
      createdAt: new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }),
      loading: true,
      matchedViews,
    };
    setMessages((prev) => [newMsg, ...prev]);
    setInput('');

    // Prepare strictly bounded, factual DB snapshot for Gemini grounding
    const institutionsPayload = views.map((v) => ({
      id: v.institution.id,
      name: v.institution.name,
      region: v.hqLocation.region,
      type: v.institution.type,
      avgSalaryManwon: v.latestSalary.avgSalary,
      startingSalaryManwon: v.latestSalary.startingSalary,
      itTrackStartingSalaryManwon: v.latestSalary.itTrackStartingSalary ?? '미공개',
      performanceBonusAvgManwon: v.latestSalary.performanceBonusAvg ?? '미공개',
      avgTenureYears: v.latestStats.avgTenureYears ?? '미확인',
      totalEmployees: v.latestStats.totalEmployees ?? '미확인',
      jobFamilies: v.jobFamilies,
      hiringYearsCount2022to2026: v.hiringFrequencyYears,
      recentHiresTotal: v.recentHiresTotal,
      requiredCertificates: v.requiredCertificatesUnion,
      requiredCertificateMode: v.latestRequirement?.requiredCertificateMode ?? 'ANY',
      preferredCertificates: v.preferredCertificatesUnion,
      languageRequirement: v.languageSummary,
      verificationStatus: v.institution.verificationStatus,
      sourceName: v.dataSource?.name ?? dataMode,
      sourceUrl: v.dataSource?.url ?? v.institution.websiteUrl,
    }));

    const postingsPayload = dataset.postings
      .filter((p) => p.status !== 'CLOSED')
      .map((p) => ({
        title: p.title,
        institutionId: p.institutionId,
        status: p.status,
        hireType: p.hireType,
        employmentType: p.employmentType,
        closeDate: p.closeDate,
      }));

    try {
      const response = await fetch('/api/ai/consult', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataMode,
          question,
          institutions: institutionsPayload,
          postings: postingsPayload,
          userProfile: {
            education: profile.education,
            major: profile.major,
            certificates: qualifications.certificateNames,
            languages: qualifications.languages.map((l) => `${l.examType} ${l.scoreLabel} (만료 ${l.expiresAt})`),
            preferredRegions: profile.preferredRegions,
            preferredJobFamilies: profile.preferredJobFamilies,
          },
          deterministicSummary: {
            topMatchedNames: matchedViews.map((v) => v.institution.name),
            certificateRoiTop: certRoiSummary.map((r) => ({
              name: r.certificateName,
              mandatoryGainInst: r.newlyEligibleInstitutions,
              preferredGainInst: r.newlyPreferredInstitutions,
            })),
          },
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const errorMessage =
          response.status === 404
            ? '정적 배포(GitHub Pages) 환경에서는 AI 컨설팅 서버가 없어 동작하지 않습니다. AI Studio 작업 공간에서 이용해 주세요. (아래 데이터베이스 매칭 결과는 정상 확인할 수 있습니다.)'
            : data?.error || 'AI 분석 서버 응답에 실패했습니다.';
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? { ...m, loading: false, error: errorMessage }
              : m
          )
        );
        return;
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                loading: false,
                aiResult: data.result,
                model: data.model,
              }
            : m
        )
      );
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId
            ? {
                ...m,
                loading: false,
                error: '네트워크 오류로 AI 서버에 연결하지 못했습니다. 아래 데이터베이스 검색 결과는 정상적으로 확인할 수 있습니다.',
              }
            : m
        )
      );
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          AI 취업 컨설턴트
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          질문을 구조화하고 실제 데이터베이스(현재 {dataMode})의 검색·계산 결과만을 근거로 분석합니다.
          미공개 항목은 추측하지 않고 &ldquo;확인 불가&rdquo;로 표기합니다.
        </p>
      </div>

      {/* Input Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#111A2E]">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void askQuestion(input);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="예: 대전에서 전산직 신입을 채용한 기관 중 평균연봉이 높은 곳을 알려줘."
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={!input.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F1D36] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1A2F54] disabled:opacity-40 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap"
          >
            <Send className="h-4 w-4" />
            <span>분석 요청</span>
          </button>
        </form>

        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">추천 질문</div>
          <div className="flex flex-wrap gap-2">
            {sampleQuestions.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void askQuestion(q)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 transition-colors text-left dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-blue-500"
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Results Stream */}
      {messages.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 px-6 py-12 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
          위 추천 질문을 클릭하거나 궁금한 조건을 자연어로 입력해 보세요.
        </div>
      ) : (
        <div className="space-y-6">
          {messages.map((msg) => (
            <article
              key={msg.id}
              className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-[#111A2E]"
            >
              <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2 dark:border-slate-800 dark:bg-slate-900/40">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{msg.question}</h2>
                <span className="text-[11px] font-mono text-slate-400 shrink-0">{msg.createdAt}</span>
              </div>

              <div className="p-5 space-y-5">
                {msg.loading && (
                  <div className="flex items-center gap-2.5 text-sm text-slate-600 dark:text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                    <span>데이터베이스 근거 조회 및 Gemini 분석 생성 중...</span>
                  </div>
                )}

                {msg.error && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{msg.error}</span>
                  </div>
                )}

                {msg.aiResult && (
                  <div className="space-y-4">
                    <div>
                      <div className="text-xs font-semibold text-blue-700 dark:text-blue-400 mb-1">
                        분석 요약 ({msg.model})
                      </div>
                      <p className="text-sm text-slate-800 leading-relaxed dark:text-slate-200">
                        {msg.aiResult.summary}
                      </p>
                    </div>

                    {msg.aiResult.keyFindings.length > 0 && (
                      <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">근거 분석</div>
                        <ul className="space-y-2.5">
                          {msg.aiResult.keyFindings.map((f, i) => (
                            <li key={i} className="text-sm">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">{f.title}</span>
                              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                                {f.detail}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {msg.aiResult.actionableAdvice.length > 0 && (
                      <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                          추천 전략
                        </div>
                        <ul className="list-disc list-inside space-y-1 text-xs text-slate-700 dark:text-slate-300">
                          {msg.aiResult.actionableAdvice.map((tip, i) => (
                            <li key={i}>{tip}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {msg.aiResult.referencedInstitutionIds && msg.aiResult.referencedInstitutionIds.length > 0 && (
                      <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                          언급된 기관 바로가기
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {msg.aiResult.referencedInstitutionIds
                            .map((id) => views.find((v) => v.institution.id === id))
                            .filter((v): v is InstitutionSummaryView => Boolean(v))
                            .map((v) => (
                              <button
                                key={v.institution.id}
                                type="button"
                                onClick={() => onSelectInstitution(v.institution.id)}
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-400"
                              >
                                <span>{v.institution.name}</span>
                                <ArrowUpRight className="h-3 w-3" />
                              </button>
                            ))}
                        </div>
                      </div>
                    )}

                    {msg.aiResult.referencedSources && msg.aiResult.referencedSources.length > 0 && (
                      <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                        <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                          근거 출처 링크
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                          {msg.aiResult.referencedSources.map((src, i) => {
                            const safe = sanitizeExternalUrl(src.url);
                            if (!safe) return null;
                            return (
                              <a
                                key={i}
                                href={safe}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-blue-700 hover:underline dark:text-blue-400"
                              >
                                <span>{src.label}</span>
                                <ArrowUpRight className="h-3 w-3" />
                              </a>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <p className="text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                      {msg.aiResult.dataDisclaimer}
                    </p>
                  </div>
                )}

                {/* Deterministic DB Grounding Table */}
                <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    데이터베이스 직접 조회 결과 ({msg.matchedViews.length}개 기관)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                          <th className="py-2 pr-3 text-left font-medium">기관명</th>
                          <th className="py-2 px-2 text-left font-medium">지역</th>
                          <th className="py-2 px-2 text-right font-medium">평균연봉</th>
                          <th className="py-2 px-2 text-right font-medium">신입 초임</th>
                          <th className="py-2 px-2 text-right font-medium">채용빈도</th>
                          <th className="py-2 pl-2 text-left font-medium">필수자격 / 어학</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {msg.matchedViews.map((v) => (
                          <tr key={v.institution.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2 pr-3">
                              <button
                                type="button"
                                onClick={() => onSelectInstitution(v.institution.id)}
                                className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-400"
                              >
                                <span>{v.institution.name}</span>
                                <ArrowUpRight className="h-3 w-3" />
                              </button>
                            </td>
                            <td className="py-2 px-2 text-slate-600 dark:text-slate-400">{v.hqLocation.region}</td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums font-medium">
                              {formatManwon(v.latestSalary.avgSalary)}
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums">
                              {formatManwon(v.latestSalary.startingSalary)}
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums">
                              {v.hiringFrequencyYears}/5년
                            </td>
                            <td className="py-2 pl-2 text-slate-600 dark:text-slate-400">
                              {(v.requiredCertificatesUnion.join(', ') || '자격무관')} · {v.languageSummary}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
