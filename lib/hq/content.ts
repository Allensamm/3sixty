// Public content pages (features, who it's for, guides, comparisons). Each page opens with a
// direct answer (what answer engines and AI assistants quote), then detail, then FAQs that are
// also published as FAQPage structured data. Facts about plans must match lib/hq/plans.ts.
// House rules: no invented statistics, never say where roles come from, and 3sixty is a
// product (never "an agent" or "a recruiter").

export type Kind = "features" | "for" | "guides" | "compare";
export type Section = { h: string; p?: string[]; list?: string[]; steps?: string[] };
export type Page = {
  kind: Kind;
  slug: string;
  /** H1 on the page. */
  title: string;
  /** <title> tag: keyword first, under ~60 characters. */
  metaTitle: string;
  /** Meta description: under ~155 characters. */
  description: string;
  /** Answer-first summary, 40–60 words: quoted by answer engines. */
  answer: string;
  sections: Section[];
  faqs: [string, string][];
  related: string[];
  updated: string;
};

export const KIND_LABEL: Record<Kind, string> = { features: "Features", for: "Who it’s for", guides: "Guides", compare: "Comparisons" };
const U = "2026-11-30";
const CHECKER = "/free-ats-cv-checker";

export const PAGES: Page[] = [
  // ── Features ──────────────────────────────────────────────────────────────
  {
    kind: "features", slug: "ai-job-matching", updated: U,
    title: "AI job matching that explains every match",
    metaTitle: "AI Job Matching From Your CV | 3sixty",
    description: "Upload your CV and 3sixty scores live job openings against your titles, skills, seniority and location, and shows you exactly why each role made the cut.",
    answer: "AI job matching reads your CV, works out your target titles, skills, seniority and preferred locations, and scores each open role against them. 3sixty checks that a role is still hiring before you see it, shows the reasons behind every score, and sends you a steady number of strong matches each day.",
    sections: [
      { h: "How 3sixty scores a role", p: ["Every opening is compared with your CV on the things a hiring manager looks at first. A role only reaches you when the overall fit clears the bar for your plan, and the strongest fits are flagged so you act on them first."], list: ["Job title: does the role match a title you hold or are targeting?", "Skills: how many of the posting’s hard skills appear in your CV?", "Seniority: is the level right for your years of experience?", "Location and work style: remote, hybrid or on-site, where you want to work.", "Freshness: newer postings rank higher, because early applications get read."] },
      { h: "Only roles that are still hiring", p: ["Job sites are full of postings that closed weeks ago. Before a role is delivered, 3sixty checks that it is still open, and roles that close later drop out of your list automatically."] },
      { h: "A steady flow, not a flood", p: ["Seeing 400 roles at once leads to rushed, generic applications. 3sixty builds a pool of good matches for you and releases them daily, so every role gets a proper application. Your plan sets how many arrive each day."] },
      { h: "You stay in control", p: ["Add or remove target titles, locations and skills at any time, and every role is re-scored the moment you do. Dismiss a role you don’t want and it leaves your list for good."] },
    ],
    faqs: [
      ["Is AI job matching better than searching job boards myself?", "It saves time and catches roles you would miss, because it checks the market around the clock and scores every role the same way. You still choose what to apply for."],
      ["What score counts as a good match?", "3sixty shows roles from a 30% fit upwards and flags the strongest. In practice, roles above about 70% are worth a tailored application; lower scores are stretch roles."],
      ["Do I need to fill in a long profile?", "No. Upload your CV and 3sixty reads it. You can adjust the titles, skills and locations it picked up afterwards."],
    ],
    related: ["/features/ats-cv-check", "/features/auto-apply", "/guides/how-to-tailor-your-cv-to-a-job-description", "/for/software-engineers"],
  },
  {
    kind: "features", slug: "expert-cv-review", updated: U,
    title: "Expert CV review by real people, back in 12 to 48 hours",
    metaTitle: "Expert CV Review Service by Real People | 3sixty",
    description: "Real CV experts rework your CV for the roles you want: ATS-safe layout, the right keywords and results-led bullets. Built from your real experience.",
    answer: "An expert CV review is a rewrite of your CV by a person who reads CVs for a living. With 3sixty you send your CV and your target roles, and an expert returns an ATS-friendly version with stronger, results-led bullet points and notes on what changed, within 48 hours on Launch, 24 on Orbit and 12 on Full 360.",
    sections: [
      { h: "What the expert changes", list: ["Structure: a single-column, ATS-safe layout with standard section headings.", "Keywords: the skills and titles your target roles ask for, used where they are true for you.", "Bullets: rewritten as action → result, with numbers where you have them.", "Summary: three or four lines that say who you are and what you want next.", "Length and focus: older or irrelevant detail trimmed so the important parts are read."] },
      { h: "Nothing is invented", p: ["Your expert only uses what is in your CV and what you tell them. Interviews and reference checks test every line, so a CV that overstates you costs you later. If something is missing, you get a note asking for it rather than a made-up claim."] },
      { h: "What you get back", p: ["A Word file and a PDF, plus notes explaining each change. You can request another review the next month, or ask 3sixty to tailor your CV for a specific job on Orbit and Full 360."] },
    ],
    faqs: [
      ["Is the review done by AI?", "No. Software finds and scores roles; the CV review is done by a person. They use tools to check ATS readability and keywords, but the writing and judgement are human."],
      ["How many reviews do I get?", "One a month on Launch (including during the free trial), two on Orbit, and as many as you need on Full 360."],
      ["Will my CV pass ATS after the review?", "It will be in a format ATS software reads reliably and use the keywords your target roles ask for. No one can promise a specific employer’s ATS ranks you first, but these are the factors it ranks on."],
    ],
    related: ["/features/ats-cv-check", "/guides/ats-friendly-cv-format", "/guides/how-to-write-cv-bullet-points-with-results", "/compare/cv-writing-service-vs-ai-cv-builder"],
  },
  {
    kind: "features", slug: "auto-apply", updated: U,
    title: "Auto-apply with a tailored cover letter for every role",
    metaTitle: "Auto Apply to Jobs With Tailored Cover Letters | 3sixty",
    description: "3sixty’s autopilot prepares a tailored cover letter and application for your strongest matches, within daily limits you set. Off until you switch it on.",
    answer: "Auto-apply sends applications for you. 3sixty’s autopilot only acts on your strongest matches, writes a cover letter tailored to each posting, and stays within a daily limit. When an employer accepts applications by email it sends them; when they require their own form, everything is prepared so you submit in one click.",
    sections: [
      { h: "Quality before volume", p: ["Mass auto-apply tools send the same CV to hundreds of roles, and most of those applications are ignored. 3sixty applies only where your fit is strong, and every application carries a cover letter written for that posting."] },
      { h: "Limits you control", list: ["Autopilot is off until you turn it on.", "Daily limits by plan: 5 applications on Launch, 15 on Orbit, 25 on Full 360.", "Set a minimum match score, so only your strongest fits are applied for.", "Every application is logged in your tracker, with the letter that was sent."] },
      { h: "Replies come to you", p: ["Applications go out with your contact details, so employers reply to you directly. Mark a role as ‘Interview’ and, on Full 360, interview prep notes are prepared automatically."] },
    ],
    faqs: [
      ["Will employers know an application was automated?", "Each application is a tailored cover letter and your CV, the same as one you would write yourself. Nothing marks it as automated."],
      ["Can I review applications before they go?", "Yes. Leave autopilot off and 3sixty prepares each application for you to check and send yourself."],
      ["Is auto-applying to jobs a good idea?", "Applying to everything is not. Applying quickly to roles you genuinely fit, with a tailored letter, is. That is what autopilot is limited to."],
    ],
    related: ["/compare/auto-apply-vs-tailored-applications", "/features/ai-job-matching", "/guides/how-many-jobs-should-you-apply-for", "/guides/how-to-follow-up-on-a-job-application"],
  },
  {
    kind: "features", slug: "ats-cv-check", updated: U,
    title: "ATS CV check against the exact job you want",
    metaTitle: "ATS CV Check Against a Job Description | 3sixty",
    description: "See how an applicant tracking system reads your CV for a specific job: parsing, keyword match, must-have requirements, job title and the recruiter skim.",
    answer: "An ATS CV check tests your CV the way screening software and recruiters do: it confirms the file can be parsed, measures how many of the posting’s required and preferred keywords your CV contains, checks stated requirements such as years and certifications, and gives you a prioritised list of fixes. You can try it free, without an account.",
    sections: [
      { h: "The five checks, in the order screening happens", steps: ["Parse: can the software read your file, find your contact details, sections and dates?", "Keywords: what share of the posting’s hard skills appear in your CV? Required skills count double.", "Requirements: years of experience, degree, certifications and languages the posting asks for.", "Job title: does your CV carry the title, or a close variant? Recruiters search by title first.", "Recruiter skim: a clear summary, dated roles, numbers and action-led bullets."] },
      { h: "Fixes, not just a score", p: ["Each finding points to a specific word or line, and each fix says what to change. Make the high-priority fixes, upload the new version, and re-check to see the score move."] },
      { h: "Inside 3sixty", p: ["Members can run the check on any matched role with one click: 3sixty reads the full posting and checks the CV already on file."] },
    ],
    faqs: [
      ["What is a good ATS score?", "On 3sixty’s check, 75% or more means likely shortlisted, 60–74% is borderline, and below 60% is likely filtered out. Keyword match carries the most weight."],
      ["Is the free checker the same as the member version?", "It runs the same checks. Members also get the full posting read automatically and their history of checks for each role."],
    ],
    related: [CHECKER, "/guides/how-to-pass-ats", "/guides/how-to-find-keywords-for-your-cv", "/guides/ats-friendly-cv-format"],
  },

  // ── Who it's for ──────────────────────────────────────────────────────────
  {
    kind: "for", slug: "software-engineers", updated: U,
    title: "Job search for software engineers, on autopilot",
    metaTitle: "Software Engineer Job Search, Matched to Your CV | 3sixty",
    description: "3sixty matches software engineers to live roles by stack, seniority and location, checks your CV against each posting’s keywords, and helps you apply fast.",
    answer: "For software engineers, 3sixty reads your stack, seniority and the roles you want, then sends you live engineering openings that fit, scored by how well your CV matches each posting. It flags missing keywords (frameworks, cloud, languages) before you apply, so your CV gets past keyword filters.",
    sections: [
      { h: "Matched on what matters in engineering hiring", list: ["Your languages and frameworks, matched as exact terms (React, not just “JavaScript”).", "Level: junior, mid, senior, staff and lead are scored separately.", "Remote, hybrid or on-site, and the time zones you can work in.", "Fresh postings first: engineering roles often fill their first interview slots within days."] },
      { h: "Keywords decide the first screen", p: ["Engineering postings list specific tools. If the posting asks for Kubernetes and your CV says “container orchestration”, keyword ranking may miss you. The CV check lists every exact term you are missing, so you can add the ones that are true."] },
      { h: "A CV that shows impact", p: ["Expert reviewers rewrite bullets around outcomes: latency cut, costs saved, incidents reduced, features shipped. They work only from what you have done."] },
    ],
    faqs: [
      ["Should my CV list every technology I’ve used?", "List the ones you could be interviewed on, grouped in a Skills section, and show the important ones in action inside your experience bullets."],
      ["Does 3sixty find remote engineering jobs?", "Yes. Set remote as your preference, with any time-zone limits, and roles are scored on it."],
    ],
    related: ["/features/ai-job-matching", "/guides/how-to-find-keywords-for-your-cv", "/for/remote-job-seekers", CHECKER],
  },
  {
    kind: "for", slug: "product-designers", updated: U,
    title: "Job search for product and UX designers",
    metaTitle: "Product Designer & UX Job Search | 3sixty",
    description: "Find live product, UX and UI design roles matched to your CV, with a CV that ATS can read: no design-heavy layouts that hide your experience.",
    answer: "Designers often lose out at the first screen because a visually styled CV can’t be read by applicant tracking systems. 3sixty matches you to live product, UX and UI roles, checks your CV can be parsed, and keeps your portfolio link front and centre, so the software and the hiring team both see your work.",
    sections: [
      { h: "Keep the portfolio, simplify the CV", p: ["Your portfolio shows your craft; your CV needs to be read by software first. Columns, icons, skill bars and text inside images are common reasons a designer’s CV comes through as fragments. Keep the CV plain and let the portfolio do the visual work."] },
      { h: "What designers are matched on", list: ["Titles: product designer, UX designer, UI designer, interaction, design systems, UX research.", "Tools and methods named in postings: Figma, prototyping, usability testing, design systems.", "Seniority and the size of team you want to join.", "Remote, hybrid or on-site."] },
    ],
    faqs: [
      ["Can I use a two-column CV as a designer?", "It is risky. Many ATS read columns out of order. Use one column for the CV you upload, and link a designed version or your portfolio."],
      ["Where should my portfolio link go?", "On the contact line under your name, as a full, clickable URL."],
    ],
    related: ["/guides/ats-friendly-cv-format", "/features/expert-cv-review", CHECKER, "/for/career-changers"],
  },
  {
    kind: "for", slug: "career-changers", updated: U,
    title: "Changing careers: find roles that value what you already do",
    metaTitle: "Career Change Job Search & CV Help | 3sixty",
    description: "3sixty finds roles where your existing skills transfer, and CV experts reframe your experience for the career you want next, without inventing anything.",
    answer: "When you change careers, the hard part is showing that your experience transfers. 3sixty scores roles on the skills you already have, not just your past job titles, so you see realistic openings in your new field. An expert review then rewrites your CV around transferable results, using only what you have actually done.",
    sections: [
      { h: "Search by skills, not just titles", p: ["Add the titles you are moving towards as targets. 3sixty scores roles on skill overlap, so a teacher moving into learning design or an accountant moving into finance operations still sees roles that fit."] },
      { h: "Reframe, don’t rewrite history", list: ["Lead with a summary that names the role you want and why you fit.", "Move the most relevant skills to the top.", "Rewrite bullets in the language of the new field: the same achievement, described the way that field talks about it.", "Add courses, certifications and projects that show you’ve started."] },
    ],
    faqs: [
      ["Will ATS reject me because my past titles don’t match?", "Titles matter, but skills and keywords carry more weight. Put your target title in your summary and make sure the posting’s key skills appear where they’re true."],
      ["Should I apply for junior roles?", "Not by default. Many transferable skills justify a mid-level role. 3sixty shows you both, scored, so you can judge."],
    ],
    related: ["/features/expert-cv-review", "/guides/how-to-tailor-your-cv-to-a-job-description", "/for/graduates", CHECKER],
  },
  {
    kind: "for", slug: "graduates", updated: U,
    title: "Graduate and entry-level job search",
    metaTitle: "Graduate & Entry-Level Job Search | 3sixty",
    description: "Find entry-level and graduate roles that match your degree, projects and skills, and get a CV that passes ATS even with little work experience.",
    answer: "Graduates are often screened out because their CV has few of the keywords a posting asks for. 3sixty matches you to entry-level and graduate roles, shows which required skills your CV is missing, and helps you add projects, coursework and internships in a way applicant tracking systems can read.",
    sections: [
      { h: "Make projects count as experience", p: ["Course projects, internships, volunteering and freelance work all show skills. List them like jobs: a title, dates, and two or three bullets with what you did and the result."] },
      { h: "Apply early", p: ["Entry-level roles attract many applicants. 3sixty sends new matches within hours of posting, so you can apply while the hiring team is still reading."] },
    ],
    faqs: [
      ["Should a graduate CV be one page?", "Usually, yes. One full page that is easy to skim beats two thin ones."],
      ["Do I need a cover letter?", "When a posting asks for one, yes. 3sixty writes one for each role, tailored to the posting."],
    ],
    related: [CHECKER, "/guides/how-to-write-cv-bullet-points-with-results", "/guides/how-many-jobs-should-you-apply-for", "/for/career-changers"],
  },
  {
    kind: "for", slug: "remote-job-seekers", updated: U,
    title: "Find remote jobs that fit your CV",
    metaTitle: "Find Remote Jobs Matched to Your CV | 3sixty",
    description: "3sixty finds live remote roles that match your skills and time zone, and checks each one is still hiring before you see it.",
    answer: "To find remote jobs that fit, set remote as your work style in 3sixty, add your time zone and target titles, and upload your CV. 3sixty scores live remote openings against your experience and sends the best fits daily.",
    sections: [
      { h: "Remote doesn’t always mean anywhere", p: ["Many remote roles are limited to a country or time zone. Read the location line carefully: 3sixty uses it when scoring, but always confirm before you apply."] },
      { h: "Stand out in a bigger pool", list: ["Name remote collaboration tools and practices you use.", "Show results you delivered while working remotely.", "Apply early: remote postings attract applicants from everywhere."] },
    ],
    faqs: [
      ["Are remote jobs more competitive?", "Usually, because they are open to more people. A tailored CV and an early application matter more."],
    ],
    related: ["/features/ai-job-matching", "/for/software-engineers", "/guides/how-to-tailor-your-cv-to-a-job-description", CHECKER],
  },

  // ── Guides ────────────────────────────────────────────────────────────────
  {
    kind: "guides", slug: "how-to-pass-ats", updated: U,
    title: "How to get your CV past an ATS (applicant tracking system)",
    metaTitle: "How to Pass ATS: Get Your CV Past the Screen",
    description: "A step-by-step guide to getting your CV through applicant tracking systems: file format, layout, keywords, job titles and knock-out requirements.",
    answer: "To get your CV past an ATS, use a single-column PDF or Word file with standard headings, put your contact details in the body, mirror the exact skills and job title from the posting where they are true for you, and state your years of experience and qualifications plainly. Then check the CV against the specific job before you apply.",
    sections: [
      { h: "What an ATS actually does", p: ["An applicant tracking system stores applications and helps recruiters search and filter them. It parses your file into fields, then recruiters search or rank candidates by keywords, job titles and knock-out questions. A CV that parses badly or lacks the posting’s terms sinks down the list, even if you are qualified."] },
      { h: "Step by step", steps: ["Use a text-based PDF or .docx: never a scan or a photo.", "Keep one column. Avoid tables, text boxes, icons and text in headers or footers.", "Use standard headings: Summary, Experience, Education, Skills.", "Put your name, email, phone and LinkedIn as the first lines of the page.", "Write dates the same way throughout, for example “Mar 2022 – Present”.", "Copy the posting’s exact skill names where they are true for you, in your Skills section and in bullets.", "Use the posting’s job title in your summary if it fits your experience.", "State hard requirements plainly: “6 years in B2B sales”, “PMP certified”.", "Run an ATS check against the specific job and fix the high-priority items."] },
      { h: "Myths to ignore", list: ["Hiding keywords in white text: modern systems strip it out and recruiters see it.", "ATS rejects every CV automatically: most rank and filter, and a person makes the call.", "One perfect CV for everything: keyword match is per posting, so tailor each one."] },
    ],
    faqs: [
      ["Can an ATS read PDFs?", "Yes, text-based PDFs parse well in modern systems. Scanned PDFs and images cannot be read. If a posting asks for Word, send .docx."],
      ["What keyword match rate do I need?", "There is no official number, but candidates matching most of the required skills rank highest. Aim to cover every required skill that is true for you."],
      ["Do ATS reject CVs with photos?", "A photo itself rarely blocks parsing, but it adds nothing for the software and is discouraged in many countries. Leave it off unless the local norm expects one."],
    ],
    related: [CHECKER, "/guides/ats-friendly-cv-format", "/guides/how-to-find-keywords-for-your-cv", "/features/ats-cv-check"],
  },
  {
    kind: "guides", slug: "how-to-tailor-your-cv-to-a-job-description", updated: U,
    title: "How to tailor your CV to a job description in 15 minutes",
    metaTitle: "How to Tailor Your CV to a Job Description",
    description: "A fast, repeatable way to tailor your CV for each job: pull the key requirements, match the language, reorder your bullets and check the result.",
    answer: "To tailor your CV to a job description, highlight the posting’s required skills and job title, use the same words in your summary and skills section where they’re true, move your most relevant achievements to the top of each role, and remove detail that doesn’t support this job. Then run a CV check against the posting to catch what you missed.",
    sections: [
      { h: "The 15-minute method", steps: ["Read the posting and list its required skills, preferred skills and stated requirements (years, degree, certifications).", "Rewrite your summary’s first line to name the job title and your strongest matching skill.", "Update your Skills section so the exact terms from the posting appear, if you have them.", "In each recent role, move the two bullets most relevant to this job to the top.", "Cut or shorten bullets that don’t support this application.", "Check the CV against the posting and fix anything high priority."] },
      { h: "What not to change", p: ["Don’t change job titles you held, dates, or claim skills you don’t have. Tailoring is choosing and wording your real experience to fit, not inventing new experience."] },
    ],
    faqs: [
      ["Do I need to tailor my CV for every job?", "For roles you really want, yes. Keyword ranking is per posting, and a tailored CV ranks and reads better."],
      ["How different should each version be?", "Usually a new summary line, an updated skills list and reordered bullets. The core of the CV stays the same."],
    ],
    related: [CHECKER, "/guides/how-to-find-keywords-for-your-cv", "/features/expert-cv-review", "/compare/auto-apply-vs-tailored-applications"],
  },
  {
    kind: "guides", slug: "how-to-find-keywords-for-your-cv", updated: U,
    title: "How to find the right keywords for your CV",
    metaTitle: "CV Keywords: How to Find the Right Ones for a Job",
    description: "Find the keywords a job posting will be screened on: hard skills, tools, certifications and the job title, and learn where to put them in your CV.",
    answer: "The right CV keywords are the hard skills, tools, certifications and job titles named in the posting you’re applying for, especially anything under ‘requirements’ or ‘must have’. Use the posting’s exact wording, include each true keyword in your Skills section and in at least one experience bullet, and skip soft-skill buzzwords.",
    sections: [
      { h: "Where keywords hide in a posting", list: ["The job title and any alternative titles in the first paragraph.", "Requirements, qualifications or ‘you have’ sections: these count most.", "Tools and platforms named in responsibilities.", "Certifications, degrees and languages.", "‘Nice to have’ sections: worth including when true, but they weigh less."] },
      { h: "Exact words beat synonyms", p: ["If the posting says “stakeholder management”, write that, not “working with partners”. Include both the acronym and the full term once: “search engine optimisation (SEO)”."] },
      { h: "Where to put them", p: ["Keywords in a Skills list help the search; the same keywords inside achievement bullets convince the reader. Do both."] },
    ],
    faqs: [
      ["How many keywords should a CV have?", "Enough to cover every required skill you genuinely have. Repeating a keyword many times does not help."],
      ["Are soft skills keywords?", "Rarely in screening. ‘Team player’ and ‘hard-working’ aren’t searched for. Show them through results instead."],
    ],
    related: [CHECKER, "/guides/how-to-pass-ats", "/guides/how-to-tailor-your-cv-to-a-job-description", "/for/software-engineers"],
  },
  {
    kind: "guides", slug: "ats-friendly-cv-format", updated: U,
    title: "ATS-friendly CV format: what to use and what to avoid",
    metaTitle: "ATS-Friendly CV Format: Layout, Fonts & File Type",
    description: "The CV format applicant tracking systems read reliably: file type, layout, headings, fonts and dates, with the common design choices that break parsing.",
    answer: "An ATS-friendly CV is a single-column, text-based PDF or Word file with standard section headings (Summary, Experience, Education, Skills), contact details in the body, consistent dates and a common font. Avoid tables, text boxes, columns, icons, skill bars, and anything placed in the page header or footer.",
    sections: [
      { h: "Use", list: ["Text-based PDF or .docx.", "One column, top to bottom.", "Standard headings.", "A common font such as Arial, Calibri or Georgia, 10–12pt.", "Dates in one format: “Jan 2023 – Present”.", "Plain bullet points."] },
      { h: "Avoid", list: ["Tables and multi-column layouts.", "Text boxes and shapes.", "Contact details in the header or footer.", "Icons, logos, photos and skill bars.", "Text inside images.", "Creative headings like “Where I’ve made an impact”."] },
      { h: "Chronological or skills-based?", p: ["Reverse-chronological is the safest format for screening software and recruiters alike. Skills-based CVs can hide dates and confuse parsers."] },
    ],
    faqs: [
      ["Is a Canva CV ATS-friendly?", "Often not, because many templates use columns, shapes and text boxes. Export a plain one-column version for applications."],
      ["How long should my CV be?", "One page for early career, two pages for most experienced candidates. Clear and skimmable matters more than length."],
    ],
    related: [CHECKER, "/guides/how-to-pass-ats", "/features/expert-cv-review", "/for/product-designers"],
  },
  {
    kind: "guides", slug: "how-to-write-cv-bullet-points-with-results", updated: U,
    title: "How to write CV bullet points that show results",
    metaTitle: "How to Write CV Bullet Points With Results",
    description: "Turn duties into achievements with the action → result formula, with examples for when you have numbers and when you don’t.",
    answer: "Strong CV bullet points start with an action verb, say what you did, and end with the result, ideally with a number: “Cut onboarding time from 3 weeks to 9 days by rebuilding the training plan.” Replace duty lists like “responsible for onboarding” with what changed because you were there.",
    sections: [
      { h: "The formula", p: ["Action verb + what you did + result. If you can, add scale (team size, budget, users) or a comparison (before → after)."] },
      { h: "Before and after", list: ["Before: “Responsible for social media.” After: “Grew Instagram followers from 4k to 19k in 8 months with a weekly content calendar.”", "Before: “Handled customer complaints.” After: “Resolved 40+ escalations a week and cut repeat complaints by a third with a new FAQ.”", "Before: “Worked on the website.” After: “Rebuilt the checkout page, raising completed orders by 12%.”"] },
      { h: "No numbers? Use these instead", list: ["Scope: “for 3 regional teams”.", "Speed: “a week ahead of schedule”.", "Recognition: “adopted as the company standard”.", "Firsts: “first hire in the role; set up the process from scratch”."] },
    ],
    faqs: [
      ["How many bullets per job?", "Three to six for recent roles, one or two for older ones."],
      ["Should I estimate numbers?", "Only if you can defend them in an interview. A careful, honest estimate (“about 30%”) is fine; an invented one isn’t."],
    ],
    related: ["/features/expert-cv-review", CHECKER, "/for/graduates", "/guides/how-to-tailor-your-cv-to-a-job-description"],
  },
  {
    kind: "guides", slug: "how-many-jobs-should-you-apply-for", updated: U,
    title: "How many jobs should you apply for each week?",
    metaTitle: "How Many Jobs Should You Apply For a Week?",
    description: "A realistic weekly application target, and why steady, well-matched applications beat bursts of mass applying.",
    answer: "Most job seekers do best with a steady 10 to 20 well-matched, tailored applications a week, rather than hundreds of generic ones. Consistency matters: applying a little every day, early in each posting’s life, keeps your pipeline full. Track replies and adjust your CV if your interview rate stays low.",
    sections: [
      { h: "Why steady beats bursts", p: ["Postings get the most attention in their first days. Applying every day to fresh, well-matched roles gets you read early, and leaves time to tailor each application."] },
      { h: "Read your numbers", list: ["Few replies across many applications: your CV or targeting needs work. Run an ATS check.", "Interviews but no offers: work on interview preparation.", "Replies only from stretch roles: you may be under-targeting. Aim higher."] },
      { h: "How 3sixty paces it", p: ["3sixty builds a pool of good matches and releases them daily, so you always have fresh, strong roles to apply for without a backlog."] },
    ],
    faqs: [
      ["Is applying to 100 jobs a week too many?", "If each one is tailored, it’s more than most people can do well. Quality drops and so does the reply rate."],
    ],
    related: ["/features/auto-apply", "/features/ai-job-matching", "/guides/how-to-follow-up-on-a-job-application", CHECKER],
  },
  {
    kind: "guides", slug: "how-to-follow-up-on-a-job-application", updated: U,
    title: "How to follow up on a job application (with templates)",
    metaTitle: "How to Follow Up on a Job Application + Templates",
    description: "When and how to follow up after applying for a job, with short email templates that are polite, specific and easy to answer.",
    answer: "Follow up on a job application about one week after applying, or a few days after the closing date. Send a short email to the hiring manager or recruiter that names the role, restates one reason you fit, and asks about next steps. Follow up once more after another week, then move on.",
    sections: [
      { h: "Template: one week after applying", p: ["Subject: Application for [Job title]", "Hi [Name], I applied for the [Job title] role on [date] and wanted to say I’m still very interested. My work on [one relevant result] maps closely to [requirement from the posting]. Is there anything else I can share to help? Best, [Your name]"] },
      { h: "Template: after an interview", p: ["Hi [Name], thank you for your time on [day]. I enjoyed hearing about [specific topic], and it confirmed how much I’d like to help with [team goal]. I look forward to hearing about next steps. Best, [Your name]"] },
      { h: "Rules of thumb", list: ["Keep it under 100 words.", "One clear question.", "No more than two follow-ups.", "Track who you contacted and when."] },
    ],
    faqs: [
      ["Is it OK to follow up on LinkedIn?", "Yes, if you can’t find an email. Keep it shorter than an email."],
    ],
    related: ["/guides/how-many-jobs-should-you-apply-for", "/features/auto-apply", "/guides/how-to-tailor-your-cv-to-a-job-description"],
  },

  // ── Comparisons ───────────────────────────────────────────────────────────
  {
    kind: "compare", slug: "3sixty-vs-job-boards", updated: U,
    title: "3sixty vs job boards: which finds you better roles?",
    metaTitle: "3sixty vs Job Boards: AI Job Search Compared",
    description: "How an AI job search service compares with searching job boards yourself: coverage, freshness, match quality, time spent and CV help.",
    answer: "Job boards show you what you search for; 3sixty searches for you. Boards are free and broad but leave the filtering, freshness checks and CV tailoring to you. 3sixty scores every role against your CV, checks it’s still hiring, delivers a steady number of strong matches each day and adds expert CV reviews. Many people use both.",
    sections: [
      { h: "Side by side", list: ["Searching: job boards, you run searches and alerts. 3sixty scans continuously against your CV.", "Relevance: boards match keywords in titles. 3sixty scores titles, skills, seniority and location, and shows why.", "Stale postings: boards often show closed roles. 3sixty checks roles are still hiring before you see them.", "CV help: boards offer none or generic tips. 3sixty runs an ATS check per job and has experts rewrite your CV.", "Applying: boards, one by one. 3sixty prepares tailored letters and can apply within limits you set.", "Cost: boards are free. 3sixty has a 10-day free trial, then from $50 a month."] },
      { h: "When a job board is enough", p: ["If you are targeting a handful of specific companies, or your field posts few roles, searching yourself works well. 3sixty pays off when you want breadth, speed and a stronger CV without spending hours a day searching."] },
    ],
    faqs: [
      ["Can I still use job boards with 3sixty?", "Yes. Use 3sixty’s ATS check on any role you find yourself, by pasting the posting into the free checker."],
    ],
    related: ["/features/ai-job-matching", "/features/expert-cv-review", "/compare/auto-apply-vs-tailored-applications", CHECKER],
  },
  {
    kind: "compare", slug: "auto-apply-vs-tailored-applications", updated: U,
    title: "Mass auto-apply vs tailored applications",
    metaTitle: "Auto Apply vs Tailored Job Applications Compared",
    description: "Does applying to hundreds of jobs automatically work? How mass auto-apply compares with fewer, tailored applications, and the middle ground.",
    answer: "Mass auto-apply tools send one CV to as many postings as possible; tailored applications send a CV and cover letter matched to each posting. Mass applying raises volume but lowers relevance, and poorly matched applications are easy to ignore. The middle ground is automated tailoring for strong matches only, which is how 3sixty’s autopilot works.",
    sections: [
      { h: "The trade-off", list: ["Mass auto-apply: high volume, low effort, generic letters, many applications to roles you don’t fit, and risk of looking careless to employers you’d like to work for later.", "Fully manual tailoring: high quality, but slow, so fewer applications and many fresh postings missed.", "Automated tailoring for strong matches: steady volume, a letter written for each posting, and only roles above your match threshold."] },
      { h: "What to look for in any auto-apply tool", list: ["A match threshold, so it doesn’t apply to everything.", "A per-posting cover letter, not one template.", "Daily limits.", "A log of exactly what was sent."] },
    ],
    faqs: [
      ["Do employers block auto-applied candidates?", "Some systems detect duplicate or bulk applications. Applying only to roles you fit, with tailored letters, avoids looking like a bulk applicant."],
    ],
    related: ["/features/auto-apply", "/guides/how-many-jobs-should-you-apply-for", "/guides/how-to-tailor-your-cv-to-a-job-description", "/compare/3sixty-vs-job-boards"],
  },
  {
    kind: "compare", slug: "cv-writing-service-vs-ai-cv-builder", updated: U,
    title: "CV writing service vs AI CV builder: which should you use?",
    metaTitle: "CV Writing Service vs AI CV Builder Compared",
    description: "Compare professional CV writers with AI CV builders on quality, accuracy, ATS readiness, speed and cost, and when a hybrid makes sense.",
    answer: "AI CV builders are fast and cheap but can produce generic wording and sometimes invent claims. A professional CV writer gives judgement and accuracy but costs more and takes longer. A hybrid (software for ATS and keyword checks, a human expert for the rewrite) gets most of both. 3sixty includes human CV reviews in every plan.",
    sections: [
      { h: "Side by side", list: ["Speed: AI builders take minutes. A traditional CV writer, often several days. 3sixty’s expert reviews take 12–48 hours depending on plan.", "Accuracy: AI can add skills or results you don’t have. A human writer works from what you provide.", "ATS readiness: depends on the template. Check any CV against a real posting before you use it.", "Tailoring: AI can tailor quickly but generically. A human tailors with judgement.", "Cost: AI builders are cheap or free. Professional writers often charge per CV. 3sixty includes reviews in the monthly plan."] },
      { h: "Our view", p: ["Use software for what it is good at: parsing checks, keyword gaps, speed. Use a person for what matters most: deciding what to say and saying it truthfully."] },
    ],
    faqs: [
      ["Is it OK to use AI to write my CV?", "Yes, as a starting point, but check every line is true and specific to you. Generic AI phrasing is easy to spot."],
    ],
    related: ["/features/expert-cv-review", CHECKER, "/guides/how-to-write-cv-bullet-points-with-results", "/compare/3sixty-vs-job-boards"],
  },
];

export const pathOf = (p: Pick<Page, "kind" | "slug">) => `/${p.kind}/${p.slug}`;
export const pagesOf = (kind: Kind) => PAGES.filter((p) => p.kind === kind);
export const findPage = (kind: Kind, slug: string) => PAGES.find((p) => p.kind === kind && p.slug === slug);
/** Title for any internal path, for "related" links. */
export function titleFor(path: string) {
  if (path === CHECKER) return "Free ATS CV checker";
  return PAGES.find((p) => pathOf(p) === path)?.title ?? path;
}
export { CHECKER };
