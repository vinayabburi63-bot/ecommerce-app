import React, { useEffect, useMemo, useState } from "react";
import {
  FiArrowUpRight,
  FiBell,
  FiBookmark,
  FiBriefcase,
  FiCheck,
  FiChevronDown,
  FiClock,
  FiExternalLink,
  FiFilter,
  FiMapPin,
  FiSearch,
  FiSliders,
  FiX,
  FiZap,
} from "react-icons/fi";
import api from "./api/axios";
import "./App.css";

const baseCategories = [
  "All roles",
  "Engineering",
  "Design",
  "Product",
  "Data",
  "Marketing",
  "Operations",
  "Sales",
  "Customer Success",
  "People",
  "Finance",
  "Other",
];

function readSavedJobs() {
  try {
    const saved = JSON.parse(localStorage.getItem("launchpad-saved-jobs") || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function formatPostedAt(job) {
  const date = new Date(job.postedAt);
  if (!job.postedAt || Number.isNaN(date.getTime())) return job.posted || "Recently";

  const now = new Date();
  const dateValue = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const todayValue = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const daysAgo = Math.max(0, Math.round((todayValue - dateValue) / 86400000));
  if (daysAgo === 0) return "Today";
  if (daysAgo === 1) return "Yesterday";
  return `${daysAgo} days ago`;
}

function JobCard({ job, saved, opened, onSave, onOpen, onApply }) {
  return (
    <article className="job-card">
      <div className="job-card-top">
        <div className={`company-mark ${job.color}`} aria-label={`${job.company} logo`}>
          {job.initials}
        </div>
        <button
          className={`icon-button save-button${saved ? " is-saved" : ""}`}
          onClick={() => onSave(job.id)}
          aria-label={saved ? `Remove ${job.role} from saved jobs` : `Save ${job.role}`}
          aria-pressed={saved}
        >
          <FiBookmark />
        </button>
      </div>
      <p className="company-name">{job.company}</p>
      <button className="job-title-button" onClick={() => onOpen(job)}>
        {job.role}
      </button>
      <div className="job-meta">
        <span><FiMapPin />{job.location}</span>
        <span><FiBriefcase />{job.workMode}</span>
      </div>
      <div className="job-tags">
        <span className="job-tag entry-tag"><FiCheck /> Fresher friendly</span>
        <span className="job-tag">{job.type}</span>
      </div>
      <div className="job-card-bottom">
        <div>
          <strong>{job.salary}</strong>
          <span className="posted-date"><FiClock /> {formatPostedAt(job)}</span>
        </div>
        <button className={`view-job-button${opened ? " applied-button" : ""}`} onClick={() => onApply(job)}>
          {opened ? "Link opened" : job.applyType === "direct" ? "Apply now" : "View listing"} <FiArrowUpRight />
        </button>
      </div>
    </article>
  );
}

function JobDetails({ job, opened, onClose, onApply }) {
  useEffect(() => {
    const closeOnEscape = event => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={event => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="job-modal" role="dialog" aria-modal="true" aria-labelledby="job-modal-title">
        <button className="icon-button modal-close" onClick={onClose} aria-label="Close job details"><FiX /></button>
        <div className={`company-mark modal-company-mark ${job.color}`}>{job.initials}</div>
        <p className="company-name">{job.company}</p>
        <h2 id="job-modal-title">{job.role}</h2>
        <div className="job-meta modal-meta">
          <span><FiMapPin />{job.location}</span>
          <span><FiBriefcase />{job.workMode} · {job.type}</span>
          <span><FiClock />{formatPostedAt(job)}</span>
        </div>
        <div className="modal-salary">{job.salary}<span>{["Not disclosed", "Competitive"].includes(job.salary) ? "" : " salary reported by source"}</span></div>
        <div className="eligibility-note"><FiZap /> Fresher-friendly criteria found in the source</div>
        <h3>About the role</h3>
        <p className="role-description">{job.description}</p>
        <h3>Skills you'll use</h3>
        <div className="job-tags modal-tags">{job.tags.map(tag => <span className="job-tag" key={tag}>{tag}</span>)}</div>
        <div className="sample-note">
          <FiExternalLink />
          {job.applyType === "direct"
            ? "A direct application link was found in the source listing. Check the destination to confirm the vacancy is still open."
            : "No direct employer application link was found. Open the source listing for its application instructions."}
        </div>
        <div className="modal-actions">
          <button className="apply-button" onClick={() => onApply(job)}>
            {opened ? "Open application link" : job.applyType === "direct" ? "Open direct application" : "View source listing"} <FiArrowUpRight />
          </button>
          <button className="secondary-button" onClick={onClose}>Back to jobs</button>
        </div>
        <a className="source-post-link" href={job.sourceUrl} target="_blank" rel="noreferrer">
          View original Telegram post <FiExternalLink />
        </a>
      </section>
    </div>
  );
}

function App() {
  const [jobs, setJobs] = useState([]);
  const [jobFeed, setJobFeed] = useState({
    lastSyncedAt: null,
    error: null,
    source: "OffCampusJobs4u.com",
    sourceUrl: "https://t.me/offcampusjobs4u",
  });
  const [isLoadingJobs, setIsLoadingJobs] = useState(true);
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("Anywhere");
  const [category, setCategory] = useState("All roles");
  const [activeTab, setActiveTab] = useState("Explore jobs");
  const [sortBy, setSortBy] = useState("Recommended");
  const [savedJobs, setSavedJobs] = useState(readSavedJobs);
  const [openedJobs, setOpenedJobs] = useState(() => {
    try {
      const opened = JSON.parse(localStorage.getItem("launchpad-opened-jobs") || "[]");
      return Array.isArray(opened) ? opened : [];
    } catch {
      return [];
    }
  });
  const [selectedJob, setSelectedJob] = useState(null);
  const [notice, setNotice] = useState("");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const categories = useMemo(() => [
    ...baseCategories,
    ...jobs.map(job => job.category).filter(item => !baseCategories.includes(item)),
  ].filter((item, index, list) => list.indexOf(item) === index), [jobs]);
  const locations = useMemo(() => [
    "Anywhere",
    ...jobs.map(job => job.location).filter(Boolean),
  ].filter((item, index, list) => list.indexOf(item) === index), [jobs]);

  useEffect(() => {
    localStorage.setItem("launchpad-saved-jobs", JSON.stringify(savedJobs));
  }, [savedJobs]);

  useEffect(() => {
    localStorage.setItem("launchpad-opened-jobs", JSON.stringify(openedJobs));
  }, [openedJobs]);

  useEffect(() => {
    let active = true;
    const fetchJobs = async () => {
      if (active) setIsLoadingJobs(true);
      try {
        const response = await api.get("/api/jobs");
        if (!active) return;
        const payload = response.data;
        setJobs(Array.isArray(payload.jobs) ? payload.jobs : []);
        setJobFeed({
          lastSyncedAt: payload.lastSyncedAt || null,
          error: payload.error || null,
          source: payload.source || "OffCampusJobs4u.com",
          sourceUrl: payload.sourceUrl || "https://t.me/offcampusjobs4u",
        });
      } catch {
        if (!active) return;
        setJobFeed(current => ({
          ...current,
          error: "Could not connect to the jobs service. Start the backend to load live listings.",
        }));
      } finally {
        if (active) setIsLoadingJobs(false);
      }
    };

    fetchJobs();
    const intervalId = window.setInterval(fetchJobs, 5 * 60 * 1000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(""), 2800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const filteredJobs = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    let result = jobs.filter(job => {
      const matchesQuery = !normalizedQuery ||
        [job.role, job.company, job.category, ...job.tags].some(value =>
          value.toLowerCase().includes(normalizedQuery)
        );
      const matchesLocation = location === "Anywhere" || job.location === location;
      const matchesCategory = category === "All roles" || job.category === category;
      const matchesTab =
        activeTab === "Saved jobs" ? savedJobs.includes(job.id) :
        activeTab === "Opened links" ? openedJobs.includes(job.id) : true;
      return matchesQuery && matchesLocation && matchesCategory && matchesTab;
    });

    if (sortBy === "Salary: high to low") {
      result = [...result].sort((a, b) =>
        Number((b.salary.match(/\d+/) || [0])[0]) - Number((a.salary.match(/\d+/) || [0])[0])
      );
    } else if (sortBy === "Newest") {
      result = [...result].sort((a, b) => a.postedDays - b.postedDays);
    }
    return result;
  }, [activeTab, jobs, openedJobs, category, location, query, savedJobs, sortBy]);

  const toggleSaved = jobId => {
    const wasSaved = savedJobs.includes(jobId);
    setSavedJobs(current => wasSaved ? current.filter(id => id !== jobId) : [...current, jobId]);
    setNotice(wasSaved ? "Removed from your saved jobs" : "Job saved for later");
  };

  const openApplication = job => {
    window.open(job.applyUrl, "_blank", "noopener,noreferrer");
    setOpenedJobs(current => current.includes(job.id) ? current : [...current, job.id]);
    setNotice(job.applyType === "direct"
      ? "Direct application link opened in a new tab"
      : "Source listing opened. Follow its application instructions.");
  };

  const clearFilters = () => {
    setQuery("");
    setLocation("Anywhere");
    setCategory("All roles");
  };

  const hasFilters = query || location !== "Anywhere" || category !== "All roles";
  const lastSynced = jobFeed.lastSyncedAt
    ? new Date(jobFeed.lastSyncedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : null;

  return (
    <div className="app-shell">
      <header className="site-header">
        <a href="#top" className="brand" aria-label="FirstStep home">
          <span className="brand-icon"><FiZap /></span>
          <span>first<span className="brand-highlight">step</span></span>
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <a className="nav-link nav-link-active" href="#jobs">Find a job</a>
          <a className="nav-link" href="#how-it-works">How it works</a>
        </nav>
        <div className="header-actions">
          <button className="header-alert-button" onClick={() => setNotice("Job alerts are coming soon — keep exploring!")}>
            <FiBell /> <span>Job alerts</span>
          </button>
          <div className="avatar" aria-label="Your profile">J</div>
        </div>
      </header>

      <main id="top">
        <section className="hero-section">
          <div className="hero-copy">
            <div className="hero-eyebrow"><span className="eyebrow-dot" /> YOUR CAREER STARTS HERE</div>
            <h1>Big things start<br />with a <em>first step.</em></h1>
            <p>Real opportunities for your first job. No years of experience required — just the potential to do great things.</p>
            <div className="hero-proof">
              <span className="hero-proof-icon"><FiCheck /></span>
              <span><strong>Freshers first.</strong> Your potential is what counts.</span>
            </div>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <div className="orbit orbit-three" />
            <div className="art-sun"><FiZap /></div>
            <div className="art-note note-top"><span className="note-icon note-lilac"><FiBriefcase /></span><span><b>Dream role</b><small>within reach</small></span><FiArrowUpRight /></div>
            <div className="art-note note-bottom"><span className="note-icon note-mint"><FiCheck /></span><span><b>First job?</b><small>You've got this.</small></span></div>
            <span className="art-star star-one">✳</span>
            <span className="art-star star-two">✦</span>
          </div>
          <div className="hero-bottom">
            <span><FiCheck /> Every listing is entry-level friendly</span>
            <span><FiCheck /> Apply directly with employers</span>
            <span><FiCheck /> Built for your next chapter</span>
          </div>
        </section>

        <section className="jobs-section" id="jobs">
          <div className="section-heading">
            <div>
              <div className="section-eyebrow">YOUR NEXT CHAPTER</div>
              <h2>Find your first <em>yes.</em></h2>
              <p>Good opportunities. Clear requirements. A real place to begin.</p>
            </div>
            <div className="listing-count"><span className="live-dot" /> {jobs.length} fresher roles from Telegram</div>
          </div>

          <div className="search-panel">
            <label className="search-field">
              <FiSearch />
              <span className="visually-hidden">Search jobs, skills, or companies</span>
              <input
                type="search"
                placeholder="Job title, skill, or company"
                value={query}
                onChange={event => setQuery(event.target.value)}
              />
            </label>
            <span className="search-divider" />
            <label className="location-field">
              <FiMapPin />
              <span className="visually-hidden">Choose a location</span>
              <select value={location} onChange={event => setLocation(event.target.value)}>
                {locations.map(item => <option key={item} value={item}>{item === "Anywhere" ? "Anywhere in India" : item}</option>)}
              </select>
              <FiChevronDown className="select-chevron" />
            </label>
            <button className="search-button" onClick={() => document.getElementById("job-listings").scrollIntoView({ behavior: "smooth" })}>
              Search jobs <FiArrowUpRight />
            </button>
          </div>
          <div className="source-status">
            <span><span className="live-dot" /> Updates from <a href={jobFeed.sourceUrl} target="_blank" rel="noreferrer">{jobFeed.source} on Telegram</a>
              {lastSynced ? ` · Synced at ${lastSynced} · Checks every 15 minutes` : " · Waiting for first sync"}
            </span>
          </div>
          {jobFeed.error && <p className="feed-error" role="status">{jobFeed.error}</p>}

          <div className="jobs-layout">
            <aside className={`filter-sidebar${mobileFiltersOpen ? " filters-open" : ""}`}>
              <div className="sidebar-heading"><span>Explore</span><button className="filter-close" onClick={() => setMobileFiltersOpen(false)} aria-label="Close filters"><FiX /></button></div>
              <div className="sidebar-links">
                <button className={activeTab === "Explore jobs" ? "sidebar-link sidebar-link-active" : "sidebar-link"} onClick={() => setActiveTab("Explore jobs")}><FiBriefcase /><span>Explore jobs</span><b>{jobs.length}</b></button>
                <button className={activeTab === "Saved jobs" ? "sidebar-link sidebar-link-active" : "sidebar-link"} onClick={() => setActiveTab("Saved jobs")}><FiBookmark /><span>Saved jobs</span><b>{savedJobs.length}</b></button>
                <button className={activeTab === "Opened links" ? "sidebar-link sidebar-link-active" : "sidebar-link"} onClick={() => setActiveTab("Opened links")}><FiExternalLink /><span>Opened links</span><b>{openedJobs.length}</b></button>
              </div>
              <div className="sidebar-rule" />
              <div className="sidebar-heading category-heading">Department</div>
              <div className="category-list">
                {categories.map((item, index) => (
                  <button className={category === item ? "category-item category-active" : "category-item"} key={item} onClick={() => setCategory(item)}>
                    <span className="category-dot" />{item}<span className="category-count">{index === 0 ? jobs.length : jobs.filter(job => job.category === item).length}</span>
                  </button>
                ))}
              </div>
              <div className="sidebar-promo">
                <div className="promo-icon"><FiZap /></div>
                <h3>Your first job<br />is out there.</h3>
                <p>Small steps add up. Save a role and come back when you're ready.</p>
                <button onClick={() => setNotice("You've got this. Your next chapter starts whenever you're ready.")}>A little motivation <FiArrowUpRight /></button>
                <span className="promo-decoration">✳</span>
              </div>
            </aside>

            <div className="listing-area" id="job-listings">
              <div className="listing-toolbar">
                <div className="listing-tabs" role="tablist" aria-label="Job lists">
                  {["Explore jobs", "Saved jobs", "Opened links"].map(tab => (
                    <button role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? "listing-tab tab-active" : "listing-tab"} key={tab} onClick={() => setActiveTab(tab)}>
                      {tab}{tab === "Saved jobs" && savedJobs.length > 0 && <span className="tab-count">{savedJobs.length}</span>}
                      {tab === "Opened links" && openedJobs.length > 0 && <span className="tab-count">{openedJobs.length}</span>}
                    </button>
                  ))}
                </div>
                <div className="toolbar-actions">
                  <button className="mobile-filter-button" onClick={() => setMobileFiltersOpen(true)}><FiSliders /> Filters</button>
                  <label className="sort-control"><FiFilter /><span className="visually-hidden">Sort jobs</span>
                    <select value={sortBy} onChange={event => setSortBy(event.target.value)}>
                      <option>Recommended</option><option>Newest</option><option>Salary: high to low</option>
                    </select><FiChevronDown className="select-chevron" />
                  </label>
                </div>
              </div>
              <div className="active-filters">
                <span className="results-summary"><strong>{filteredJobs.length}</strong> {activeTab === "Explore jobs" ? "roles" : activeTab.toLowerCase()} for your next step</span>
                {hasFilters && <button className="clear-filters" onClick={clearFilters}>Clear filters <FiX /></button>}
              </div>
              {filteredJobs.length > 0 ? (
                <div className="job-grid">
                  {filteredJobs.map(job => (
                    <JobCard
                      key={job.id}
                      job={job}
                      saved={savedJobs.includes(job.id)}
                      opened={openedJobs.includes(job.id)}
                      onSave={toggleSaved}
                      onOpen={setSelectedJob}
                      onApply={openApplication}
                    />
                  ))}
                </div>
              ) : isLoadingJobs ? (
                <div className="empty-state">
                  <div className="empty-icon"><FiClock /></div>
                  <h3>Checking the latest channel posts</h3>
                  <p>Fresh openings will appear here as soon as the source sync finishes.</p>
                </div>
              ) : (
                <div className="empty-state">
                  <div className="empty-icon"><FiSearch /></div>
                  <h3>{jobs.length === 0 && activeTab === "Explore jobs" ? "No fresher roles found in recent posts" : "No roles found just yet"}</h3>
                  <p>{activeTab === "Saved jobs" ? "Save a role that catches your eye and it will be waiting here." : activeTab === "Opened links" ? "Application links you open will show up here." : jobs.length === 0 ? "The latest public Telegram posts are checked for fresher eligibility. Visit the channel to see all posts." : "Try another search or clear a filter to see more opportunities."}</p>
                  {jobs.length === 0 && activeTab === "Explore jobs" && <a className="secondary-button" href={jobFeed.sourceUrl} target="_blank" rel="noreferrer">Open Telegram channel</a>}
                  {(hasFilters || activeTab !== "Explore jobs") && <button className="secondary-button" onClick={() => { clearFilters(); setActiveTab("Explore jobs"); }}>Explore all roles</button>}
                </div>
              )}
              <div className="listing-footnote"><FiCheck /> Roles are included only when the source mentions fresher, graduate, internship, or entry-level eligibility. Confirm details and availability on the employer's page.</div>
            </div>
          </div>
        </section>

        <section className="how-section" id="how-it-works">
          <div className="how-intro"><div className="section-eyebrow">NO EXPERIENCE? NO PROBLEM.</div><h2>Everyone starts<br />somewhere.</h2><p>We make the first step feel a little less like a leap.</p></div>
          <div className="how-steps">
            <div className="how-step"><span>01</span><div className="step-icon"><FiSearch /></div><h3>Find your fit</h3><p>Explore roles picked for people just starting out.</p></div>
            <div className="step-connector" />
            <div className="how-step"><span>02</span><div className="step-icon"><FiBookmark /></div><h3>Save what clicks</h3><p>Keep your shortlist close while you figure out what's next.</p></div>
            <div className="step-connector" />
            <div className="how-step"><span>03</span><div className="step-icon"><FiArrowUpRight /></div><h3>Take your first step</h3><p>Apply directly on the employer's careers page.</p></div>
          </div>
        </section>
      </main>
      <footer className="site-footer"><a href="#top" className="brand footer-brand"><span className="brand-icon"><FiZap /></span><span>first<span className="brand-highlight">step</span></span></a><span>Made for the beginning of something good.</span><span>© 2026 FirstStep</span></footer>

      {selectedJob && (
        <JobDetails
          job={selectedJob}
          opened={openedJobs.includes(selectedJob.id)}
          onClose={() => setSelectedJob(null)}
          onApply={openApplication}
        />
      )}
      {notice && <div className="toast" role="status"><FiCheck />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss notification"><FiX /></button></div>}
      {mobileFiltersOpen && <button className="mobile-filter-backdrop" onClick={() => setMobileFiltersOpen(false)} aria-label="Close filters" />}
    </div>
  );
}

export default App;
