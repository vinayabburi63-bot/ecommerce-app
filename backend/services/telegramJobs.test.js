const test = require("node:test");
const assert = require("node:assert/strict");
const { parseTelegramPosts, parseJobArticle } = require("./telegramJobs");

test("parses public Telegram posts and extracts their source links", () => {
  const html = `
    <div class="tgme_widget_message" data-post="offcampusjobs4u/1234">
      <div class="tgme_widget_message_text">
        <b>Acme Recruitment 2026 – Graduate Data Analyst<br><br>Apply Link-</b>
        <a href="https://offcampusjobs4u.com/acme-graduate-analyst/">listing</a>
      </div>
      <a class="tgme_widget_message_date"><time datetime="${new Date().toISOString()}"></time></a>
    </div>`;

  const [post] = parseTelegramPosts(html);

  assert.equal(post.id, "1234");
  assert.equal(post.title, "Acme Recruitment 2026 – Graduate Data Analyst");
  assert.equal(post.articleUrl, "https://offcampusjobs4u.com/acme-graduate-analyst/");
  assert.equal(post.sourceUrl, "https://t.me/offcampusjobs4u/1234");
});

test("keeps fresher roles with direct application links and excludes experienced roles", () => {
  const post = {
    id: "1234",
    title: "Acme Recruitment 2026 – Graduate Data Analyst",
    text: "Acme Recruitment 2026 – Graduate Data Analyst",
    articleUrl: "https://offcampusjobs4u.com/acme-graduate-analyst/",
    sourceUrl: "https://t.me/offcampusjobs4u/1234",
    postedAt: new Date().toISOString(),
  };
  const article = `
    <html>
      <head><meta property="og:description" content="Graduate data analyst role in Bengaluru." /></head>
      <body><article><h1>Acme Recruitment 2026 – Graduate Data Analyst</h1>
        <div class="entry-content">
          <p>Entry-level role. No prior experience required.</p>
          <table>
            <tr><td>Company</td><td>Acme</td></tr>
            <tr><td>Job Role</td><td>Graduate Data Analyst</td></tr>
            <tr><td>Salary/CTC</td><td>Best in Industry</td></tr>
            <tr><td>Other benefits</td><td>₹9–16 LPA insurance coverage</td></tr>
          </table>
          <table><tr><td>Last Date</td><td>31 December 2026</td></tr></table>
          <h2>How to Apply</h2>
          <a href="https://careers.rtx.com/jobs/1234">Apply for Acme Graduate Data Analyst</a>
        </div></article></body>
    </html>`;

  const job = parseJobArticle(post, article);
  assert.equal(job.company, "Acme");
  assert.equal(job.role, "Graduate Data Analyst");
  assert.equal(job.salary, "Competitive");
  assert.equal(job.workMode, "Not specified");
  assert.equal(job.applyUrl, "https://careers.rtx.com/jobs/1234");
  assert.equal(job.applyType, "direct");
  assert.equal(job.category, "Data");

  const seniorJob = parseJobArticle({
    ...post,
    title: "Acme Senior Software Engineer",
  }, article.replace("Graduate Data Analyst", "Senior Software Engineer"));
  assert.equal(seniorJob, null);

  const internationalInternship = parseJobArticle({
    ...post,
    title: "Fresh startup jobs in Europe",
    text: "Software Intern roles at startups in Stockholm and London.",
    articleUrl: null,
  }, "");
  assert.equal(internationalInternship, null);

  const expiredRole = parseJobArticle(post, article.replace("31 December 2026", "01 January 2020"));
  assert.equal(expiredRole, null);

  const disclosedSalary = parseJobArticle(post, article.replace("Best in Industry", "₹9–16 LPA"));
  assert.equal(disclosedSalary.salary, "₹9–16 LPA");
});
