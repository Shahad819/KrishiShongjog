import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { useLanguage } from '../i18n';
import './agri-helpdesk.css';
import KrishiBondhuPlanner from './KrishiBondhuPlanner';
import CropCalendarView from './CropCalendarView';

function getUser() { try { return JSON.parse(localStorage.getItem('shashyaSetuUser') || 'null'); } catch { return null; } }
const topicOrder = ['cultivation', 'faq', 'prevention', 'profit'];
const labels = {
  cultivation: ['Cultivation process', 'চাষাবাদ পদ্ধতি'],
  faq: ['Frequently asked questions', 'সাধারণ প্রশ্নোত্তর'],
  prevention: ['Pest & disease prevention', 'রোগ ও পোকা প্রতিরোধ'],
  profit: ['Improve farm profit', 'লাভ বাড়ানোর উপায়'],
};

export default function KrishiBondhuKnowledge() {
  const { language, t } = useLanguage();
  const isBn = language === 'bn';
  const user = getUser();
  const [catalog, setCatalog] = useState([]);
  const [sources, setSources] = useState([]);
  const [cropId, setCropId] = useState('rice');
  const [topicId, setTopicId] = useState('cultivation');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState({});
  const [activeModule, setActiveModule] = useState('knowledge');
  const auth = useMemo(() => ({ headers: { Authorization: `Bearer ${user?.token || ''}` } }), [user?.token]);

  useEffect(() => {
    if (!user?.token) { setError(t('Please log in again to use KrishiBondhu.')); setLoading(false); return; }
    axios.get('/api/v1/krishi-bondhu/knowledge', auth)
      .then(({ data }) => { setCatalog(data.crops || []); setSources(data.sources || []); })
      .catch(err => setError(err.response?.data?.message || t('Could not load the crop knowledge library.')))
      .finally(() => setLoading(false));
  }, [auth, user?.token]);

  const crop = catalog.find(c => c.id === cropId) || catalog[0];
  const topic = crop?.topics?.find(x => x.id === topicId) || crop?.topics?.[0];
  const filteredItems = (topic?.items || []).filter(item => !query.trim() || item.join(' ').toLowerCase().includes(query.toLowerCase()));

  return <main className="agri-helpdesk-page kb-page">
    <header className="agri-helpdesk-hero">
      <div><span className="agri-helpdesk-eyebrow">KRISHISHONGJOG · BANGLADESH FARM KNOWLEDGE</span>
        <h1>KrishiBondhu</h1>
        <p>{isBn ? 'ফসলভিত্তিক চাষাবাদ, সাধারণ প্রশ্নোত্তর, রোগ-পোকা প্রতিরোধ এবং লাভ বাড়ানোর ব্যবহারিক নির্দেশনা—সব এক জায়গায়।' : 'Crop-specific cultivation guides, common questions, prevention practices and practical ways to improve farm returns—all inside the app.'}</p>
      </div><span className="agri-ai-status">{isBn ? 'কৃষি জ্ঞানকেন্দ্র' : 'Agricultural knowledge center'}</span>
    </header>

    <nav className="kb-module-tabs" aria-label="KrishiBondhu tools">
      <button type="button" className={activeModule === 'knowledge' ? 'active' : ''} onClick={() => setActiveModule('knowledge')}>{isBn ? 'ফসলের জ্ঞানভান্ডার' : 'Crop knowledge library'}</button>
      <button type="button" className={activeModule === 'planner' ? 'active' : ''} onClick={() => setActiveModule('planner')}>{isBn ? 'লাভ, সার ও সেচ ক্যালকুলেটর' : 'Profit, fertilizer & irrigation tools'}</button>
      <button type="button" className={activeModule === 'calendar' ? 'active' : ''} onClick={() => setActiveModule('calendar')}>{isBn ? 'ফসল ক্যালেন্ডার' : 'Crop calendar'}</button>
    </nav>

    {activeModule === 'planner' ? <KrishiBondhuPlanner /> : activeModule === 'calendar' ? <CropCalendarView /> : <>
    <section className="agri-context-panel kb-select-panel">
      <div><h2>{isBn ? 'আপনার ফসল নির্বাচন করুন' : 'Choose your crop'}</h2><p className="agri-chat-disclaimer">{isBn ? 'ফসল নির্বাচন করলে সেই ফসলের জন্য প্রাসঙ্গিক নির্দেশনা ও প্রশ্নোত্তর দেখাবে।' : 'Choose a crop to display relevant guidance and frequently asked questions.'}</p></div>
      <div className="kb-crop-grid">
        {catalog.map(item => <button type="button" key={item.id} className={`kb-crop-option ${cropId === item.id ? 'active' : ''}`} onClick={() => { setCropId(item.id); setTopicId('cultivation'); setQuery(''); setExpanded({}); }}>
          <strong>{isBn ? item.nameBn : item.name}</strong><small>{isBn ? item.seasonBn : item.season}</small>
        </button>)}
      </div>
    </section>

    {loading && <section className="agri-context-panel">{isBn ? 'তথ্য লোড হচ্ছে…' : 'Loading crop knowledge…'}</section>}
    {error && <section className="agri-context-panel agri-chat-error" role="alert">{error}</section>}

    {crop && !loading && <>
      <section className="agri-context-panel kb-crop-intro">
        <div><span className="agri-helpdesk-eyebrow">{isBn ? 'ফসল নির্দেশিকা' : 'CROP GUIDE'}</span><h2>{isBn ? crop.nameBn : crop.name}</h2><p>{isBn ? crop.summaryBn : crop.summary}</p></div>
        <div className="kb-season"><small>{isBn ? 'মৌসুম' : 'SEASON'}</small><strong>{isBn ? crop.seasonBn : crop.season}</strong></div>
      </section>

      <section className="agri-chat-panel kb-library-panel">
        <div className="kb-topic-tabs" role="tablist" aria-label="Knowledge topics">
          {topicOrder.map(id => <button type="button" role="tab" aria-selected={topicId === id} className={topicId === id ? 'active' : ''} key={id} onClick={() => { setTopicId(id); setQuery(''); setExpanded({}); }}>{isBn ? labels[id][1] : labels[id][0]}</button>)}
        </div>
        <div className="kb-topic-heading"><div><h2>{isBn ? labels[topicId][1] : labels[topicId][0]}</h2><p>{isBn ? 'নিচের বিষয় নির্বাচন করে বিস্তারিত পড়ুন।' : 'Select a topic to expand the practical guidance.'}</p></div>
          <input className="kb-filter" value={query} onChange={e => setQuery(e.target.value)} placeholder={isBn ? 'এই অংশে খুঁজুন…' : 'Filter this section…'} aria-label="Filter knowledge" />
        </div>
        <div className="kb-article-list">
          {filteredItems.map((item, index) => <article className="kb-article" key={`${topicId}-${index}`}>
            <button type="button" className="kb-article-toggle" aria-expanded={expanded[index] ?? topicId !== 'faq'} onClick={() => setExpanded(prev => ({ ...prev, [index]: !prev[index] }))}>
              <span><small>{String(index + 1).padStart(2, '0')}</small><strong>{isBn ? item[2] : item[0]}</strong></span><b>{expanded[index] ? '−' : '+'}</b>
            </button>
            {(expanded[index] ?? topicId !== 'faq') && <div className="kb-article-answer">{isBn ? item[3] : item[1]}</div>}
          </article>)}
          {!filteredItems.length && <p className="agri-chat-disclaimer">{isBn ? 'কোনো মিল পাওয়া যায়নি। অন্য শব্দ দিয়ে খুঁজুন।' : 'No matching guidance. Try another search term.'}</p>}
        </div>
      </section>
    </>}

    <section className="agri-context-panel kb-sources">
      <h2>{isBn ? 'তথ্যের ভিত্তি ও উৎস' : 'Knowledge basis & sources'}</h2>
      <p className="agri-chat-disclaimer">{isBn ? 'প্রাতিষ্ঠানিক কৃষি তথ্য থেকে বাছাই করা সারাংশ এই অ্যাপেই দেখানো হয়। উৎসের নাম এখানে তথ্যের স্বচ্ছতার জন্য; এগুলোতে ক্লিক করে নতুন ট্যাব খোলার দরকার নেই।' : 'Selected summaries from institutional agricultural knowledge are displayed inside this app. Source names are shown for transparency; you do not need to open another tab.'}</p>
      <div className="kb-source-grid">{sources.map(source => <article className="kb-source-card" key={source.id}><strong>{isBn ? source.nameBn : source.name}</strong><p>{isBn ? source.detailBn : source.detail}</p></article>)}</div>
      <p className="agri-chat-disclaimer">{isBn ? 'গুরুত্বপূর্ণ: এটি যাচাইকৃত স্থির জ্ঞানভান্ডার, লাইভ সরকারি API নয়। জেলা, জাত, মাটি ও আবহাওয়া অনুযায়ী ফল ভিন্ন হতে পারে। রোগ শনাক্তকরণ আলাদা মডিউলে করুন; সার/বালাইনাশকের মাত্রা মাটি পরীক্ষা ও স্থানীয় কৃষি কর্মকর্তার নির্দেশনা অনুযায়ী ঠিক করুন।' : 'Important: this is a curated local knowledge library, not a live government API. Results vary by district, variety, soil and weather. Use the separate disease module for diagnosis; determine fertilizer and pesticide rates from soil tests and local extension guidance.'}</p>
    </section>
    </>}
  </main>;
}
