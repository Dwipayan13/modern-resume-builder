(function(global) {
    'use strict';

    // 13 Target Role Tracks (Skills, Projects, Certifications, Starter Summaries)
    const CAREER_ROLES = {
        'software-developer': {
            id: 'software-developer',
            name: 'Software Developer',
            category: 'Engineering',
            coreSkills: ['Data Structures', 'Algorithms', 'Git', 'SQL', 'REST APIs', 'Unit Testing', 'OOP', 'Linux'],
            preferredSkills: ['Docker', 'CI/CD', 'TypeScript', 'Python', 'System Design', 'Cloud Fundamentals'],
            projects: [
                { title: 'Task Queue & Webhook Worker Service', desc: 'Built an idempotent background job runner with retry backoff, dead-letter logging, and SQLite/PostgreSQL persistence.' },
                { title: 'CLI Developer Productivity Toolkit', desc: 'Created a documented command-line utility with unit tests and automated release packaging.' }
            ],
            certifications: ['AWS Certified Cloud Practitioner', 'Meta Back-End Developer Certificate', 'freeCodeCamp Algorithms & Data Structures']
        },
        'full-stack-developer': {
            id: 'full-stack-developer',
            name: 'Full Stack Developer',
            category: 'Engineering',
            coreSkills: ['HTML', 'CSS', 'JavaScript', 'TypeScript', 'React', 'Node.js', 'SQL', 'REST APIs', 'Git'],
            preferredSkills: ['Next.js', 'PostgreSQL', 'Docker', 'Redis', 'Authentication (JWT/OAuth)', 'Testing'],
            projects: [
                { title: 'Multi-Tenant SaaS Workspace App', desc: 'Developed full-stack dashboard with role-based auth, PostgreSQL schema migrations, and REST API endpoints.' },
                { title: 'Real-Time Collaborative Kanban Board', desc: 'Built optimistic UI state updates paired with persistent backend sync and validation.' }
            ],
            certifications: ['Meta Full-Stack Engineer Certificate', 'Full Stack Open (University of Helsinki)', 'AWS Developer Associate']
        },
        'frontend-developer': {
            id: 'frontend-developer',
            name: 'Frontend Developer',
            category: 'Engineering',
            coreSkills: ['HTML5', 'CSS3', 'JavaScript (ES6+)', 'TypeScript', 'React', 'Responsive Design', 'Accessibility (WCAG)', 'Git'],
            preferredSkills: ['Tailwind CSS', 'Next.js', 'Core Web Vitals Optimization', 'State Management', 'Playwright/Jest'],
            projects: [
                { title: 'Accessible Component Design System', desc: 'Authored keyboard-navigable UI primitives with documented tokens, focus management, and visual states.' },
                { title: 'Performance-First Media Dashboard', desc: 'Optimized lazy image loading, debounced filtering, and semantic ARIA landmarks.' }
            ],
            certifications: ['Meta Front-End Developer Certificate', 'Google Web Accessibility Fundamentals', 'W3Cx Front-End Web Developer']
        },
        'backend-developer': {
            id: 'backend-developer',
            name: 'Backend Developer',
            category: 'Engineering',
            coreSkills: ['Node.js', 'Python', 'Java', 'SQL', 'PostgreSQL', 'REST APIs', 'Authentication', 'Git', 'Testing'],
            preferredSkills: ['Docker', 'Redis', 'Message Queues', 'Rate Limiting', 'Microservices', 'OpenAPI/Swagger'],
            projects: [
                { title: 'Rate-Limited API Gateway & Auth Service', desc: 'Implemented PBKDF2/Argon2 password hashing, CSRF protection, sliding-window rate limits, and audit logs.' },
                { title: 'High-Throughput Order Processing Pipeline', desc: 'Designed transactional SQL schemas with indexed queries and idempotency keys.' }
            ],
            certifications: ['PostgreSQL Associate Certification', 'AWS Solutions Architect Associate', 'Oracle Java SE Programmer']
        },
        'data-analyst': {
            id: 'data-analyst',
            name: 'Data Analyst',
            category: 'Data',
            coreSkills: ['SQL', 'Excel', 'Python', 'Data Visualization', 'Tableau / Power BI', 'Statistics', 'Data Cleaning'],
            preferredSkills: ['Pandas', 'Looker Studio', 'A/B Testing', 'ETL Pipelines', 'KPI Modeling'],
            projects: [
                { title: 'Customer Retention & Cohort Analysis', desc: 'Cleaned transactional datasets in SQL and Python to surface retention cohorts and churn drivers.' },
                { title: 'Executive Sales KPI Dashboard', desc: 'Designed drill-down regional and margin dashboards with documented metric definitions.' }
            ],
            certifications: ['Google Data Analytics Professional Certificate', 'Microsoft Power BI Data Analyst (PL-300)', 'SQL for Data Science']
        },
        'data-scientist': {
            id: 'data-scientist',
            name: 'Data Scientist',
            category: 'Data',
            coreSkills: ['Python', 'SQL', 'Statistics', 'Probability', 'Scikit-Learn', 'Pandas', 'Feature Engineering', 'Experimentation'],
            preferredSkills: ['PyTorch', 'XGBoost', 'MLflow', 'A/B Testing', 'Model Interpretability (SHAP)'],
            projects: [
                { title: 'Time-Series Demand Forecasting Pipeline', desc: 'Compared seasonal baselines against gradient-boosted models using walk-forward validation.' },
                { title: 'Churn Propensity Scoring & Calibration', desc: 'Built cross-validated classification workflows with precision-recall analysis and feature attribution.' }
            ],
            certifications: ['DeepLearning.AI Machine Learning Specialization', 'IBM Data Science Professional Certificate', 'AWS Machine Learning Specialty']
        },
        'cybersecurity': {
            id: 'cybersecurity',
            name: 'Cybersecurity Analyst',
            category: 'Security',
            coreSkills: ['Network Security', 'TCP/IP', 'Linux', 'OWASP Top 10', 'Vulnerability Assessment', 'Incident Response', 'SIEM'],
            preferredSkills: ['Python Scripting', 'Cloud IAM', 'Wireshark', 'Burp Suite', 'NIST Framework'],
            projects: [
                { title: 'Automated Web Header & OWASP Auditor', desc: 'Built a Python scanner checking CSP, HSTS, CORS headers, and insecure cookie flags for staging targets.' },
                { title: 'Log Anomaly & Brute-Force Detector', desc: 'Parsed SSH and Nginx logs to alert on credential-stuffing patterns and unexpected IP bursts.' }
            ],
            certifications: ['CompTIA Security+', 'ISC2 Certified in Cybersecurity (CC)', 'Google Cybersecurity Certificate']
        },
        'engineering': {
            id: 'engineering',
            name: 'Core Engineering (CAD / Systems / Embedded)',
            category: 'Core Engineering',
            coreSkills: ['CAD / SolidWorks', 'MATLAB', 'Project Documentation', 'Root Cause Analysis', 'Quality Assurance', 'C / Python'],
            preferredSkills: ['Six Sigma', 'AutoCAD', 'PLC / Embedded Systems', 'FEA / Simulation', 'Technical Specifications'],
            projects: [
                { title: 'Thermal & Structural Load Study', desc: 'Modeled assembly tolerances and documented safety factors across operating thermal ranges.' },
                { title: 'Automated Sensor Telemetry Logger', desc: 'Collected real-time microcontroller readings with calibration scripts and CSV export.' }
            ],
            certifications: ['Certified SolidWorks Associate (CSWA)', 'Lean Six Sigma Green Belt', 'FE (Fundamentals of Engineering)']
        },
        'business-management': {
            id: 'business-management',
            name: 'Business & Management',
            category: 'Business',
            coreSkills: ['Project Management', 'Stakeholder Communication', 'Excel', 'Agile / Scrum', 'Budget Planning', 'Process Improvement'],
            preferredSkills: ['SQL', 'Jira / Asana', 'OKR Tracking', 'Vendor Management', 'Risk Mitigation'],
            projects: [
                { title: 'Cross-Functional Delivery Playbook', desc: 'Standardized sprint kickoff checklists, dependency tracking, and weekly risk registers.' },
                { title: 'Operations Cost & SLA Audit', desc: 'Mapped bottlenecks across vendor handoffs and documented standardized SLAs.' }
            ],
            certifications: ['CAPM / PMP (PMI)', 'Google Project Management Certificate', 'Certified ScrumMaster (CSM)']
        },
        'marketing': {
            id: 'marketing',
            name: 'Digital & Growth Marketing',
            category: 'Business',
            coreSkills: ['SEO', 'Content Strategy', 'Google Analytics (GA4)', 'Email Marketing', 'Copywriting', 'Campaign Analytics'],
            preferredSkills: ['Paid Social / Google Ads', 'HubSpot / CRM', 'Conversion Rate Optimization', 'A/B Testing'],
            projects: [
                { title: 'Organic SEO Content Cluster Audit', desc: 'Conducted search intent mapping, internal linking updates, and conversion funnel tracking in GA4.' },
                { title: 'Lifecycle Onboarding Email Sequence', desc: 'Designed segmented drip copy with clear CTAs and open/click cohort analysis.' }
            ],
            certifications: ['Google Analytics (GA4) Certification', 'HubSpot Content Marketing', 'Meta Blueprint Digital Marketing Associate']
        },
        'finance': {
            id: 'finance',
            name: 'Finance & Accounting',
            category: 'Business',
            coreSkills: ['Financial Modeling', 'Excel (Pivot Tables/VBA)', 'Financial Statements', 'Valuation', 'Budgeting', 'Forecasting'],
            preferredSkills: ['SQL', 'Power BI', 'GAAP / IFRS', 'Variance Analysis', 'Bloomberg / Capital IQ'],
            projects: [
                { title: '3-Statement DCF Valuation Model', desc: 'Built dynamic revenue sensitivity tables and working-capital schedules from public 10-K filings.' },
                { title: 'Monthly Budget vs. Actual Variance Tracker', desc: 'Automated department spend rollups with executive commentary templates.' }
            ],
            certifications: ['CFA Level I Candidate / Charter', 'FMVA (Corporate Finance Institute)', 'Bloomberg Market Concepts (BMC)']
        },
        'healthcare': {
            id: 'healthcare',
            name: 'Healthcare & Health Informatics',
            category: 'Healthcare',
            coreSkills: ['Patient Care Coordination', 'EHR Systems', 'HIPAA Compliance', 'Clinical Documentation', 'Medical Terminology', 'Quality Safety'],
            preferredSkills: ['Healthcare Analytics', 'HL7 / FHIR Basics', 'Excel', 'Triage Protocols', 'Care Plan Audit'],
            projects: [
                { title: 'Clinic Intake Workflow Documentation Guide', desc: 'Streamlined patient onboarding checklists and HIPAA-compliant records verification steps.' },
                { title: 'Readmission Follow-Up Checklist System', desc: 'Organized 48-hour post-discharge check-in tracking to reduce missed follow-up appointments.' }
            ],
            certifications: ['Basic Life Support (BLS)', 'HIPAA Privacy & Security Training', 'CAHIMS (Health Information Systems)']
        },
        'freshers-internships': {
            id: 'freshers-internships',
            name: 'Freshers & Internships',
            category: 'Early Career',
            coreSkills: ['Git & GitHub', 'Problem Solving', 'Core Coursework', 'Team Collaboration', 'Technical Writing', 'Communication'],
            preferredSkills: ['Personal Capstone Projects', 'Open Source Contributions', 'Hackathons', 'SQL / Python / JS'],
            projects: [
                { title: 'Final-Year Capstone Project', desc: 'Designed, documented, and presented an end-to-end team software or engineering solution.' },
                { title: 'Open-Source Documentation & Bug Fixes', desc: 'Submitted pull requests improving test coverage and setup guides for public repositories.' }
            ],
            certifications: ['Verified University Coursework', 'CS50x Introduction to Computer Science', 'GitHub Foundations']
        }
    };

    // Verified Skill Assessment Bank (14 CS & Software Categories)
    const SKILL_QUIZZES = {
        Java: [
            { difficulty: 'Beginner', q: 'Which keyword prevents a Java class from being subclassed?', opts: ['static', 'final', 'private', 'abstract'], ans: 1, exp: 'Marking a class `final` prevents inheritance by any subclass.' },
            { difficulty: 'Intermediate', q: 'What is the time complexity of `HashMap.get(key)` on average in Java 8+?', opts: ['O(log n)', 'O(n)', 'O(1)', 'O(n log n)'], ans: 2, exp: 'HashMap provides constant O(1) average lookup using hash buckets (with tree bins O(log n) worst-case per collided bucket in Java 8+).' },
            { difficulty: 'Advanced', q: 'Which interface must an object implement to be used in a try-with-resources statement?', opts: ['Serializable', 'Comparable', 'AutoCloseable', 'Cloneable'], ans: 2, exp: '`java.lang.AutoCloseable` (or `Closeable`, which extends it) enables automatic closing at the end of a try-with-resources block.' }
        ],
        Python: [
            { difficulty: 'Beginner', q: 'What is the output of `len({1, 2, 2, 3})` in Python?', opts: ['4', '3', '2', 'TypeError'], ans: 1, exp: 'Python sets store unique elements only, so `{1, 2, 2, 3}` evaluates to `{1, 2, 3}` with length 3.' },
            { difficulty: 'Intermediate', q: 'Which Python structure creates items lazily one at a time without storing the full sequence in memory?', opts: ['List comprehension `[x for x in ...]`', 'Tuple literal `(1, 2, 3)`', 'Generator expression `(x for x in ...)`', 'Dict comprehension `{k: v for ...}`'], ans: 2, exp: 'Generator expressions yield elements lazily via iteration (`__next__`), using O(1) memory for sequence storage.' },
            { difficulty: 'Advanced', q: 'Why can mutable default arguments (like `def f(items=[]):`) cause bugs in Python?', opts: ['Lists are immutable', 'Default arguments are evaluated once at function definition time', 'Python forbids list arguments', 'They clear on every call'], ans: 1, exp: 'Default argument objects are bound once when `def` executes, so mutating the default object persists across calls.' }
        ],
        C: [
            { difficulty: 'Beginner', q: 'Which standard library function allocates zero-initialized memory in C?', opts: ['malloc()', 'calloc()', 'realloc()', 'alloca()'], ans: 1, exp: '`calloc(num, size)` allocates memory for an array and initializes all bytes to zero.' },
            { difficulty: 'Intermediate', q: 'What happens if you dereference a pointer after calling `free(ptr)` without reassigning it?', opts: ['Automatic zero return', 'Undefined behavior (dangling pointer)', 'Compile-time error', 'Memory is reclaimed safely twice'], ans: 1, exp: 'Dereferencing freed memory accesses a dangling pointer and causes undefined behavior.' },
            { difficulty: 'Advanced', q: 'What does `const int *p` mean in C?', opts: ['Constant pointer to mutable int', 'Pointer to a constant int (cannot modify *p through p)', 'Both pointer and int are immutable', 'Syntax error'], ans: 1, exp: '`const int *p` means `*p` cannot be modified via `p`, though `p` itself can point elsewhere.' }
        ],
        'C++': [
            { difficulty: 'Beginner', q: 'Which C++ feature ensures a destructor runs automatically when a stack object leaves scope?', opts: ['RAII', 'Friend functions', 'Virtual tables', 'Operator overloading'], ans: 0, exp: 'RAII (Resource Acquisition Is Initialization) ties resource lifetime to object scope so destructors run deterministically.' },
            { difficulty: 'Intermediate', q: 'Which smart pointer enforces single, exclusive ownership of a heap object?', opts: ['std::shared_ptr', 'std::weak_ptr', 'std::unique_ptr', 'std::auto_ptr'], ans: 2, exp: '`std::unique_ptr` owns its managed object exclusively and cannot be copied, only moved.' },
            { difficulty: 'Advanced', q: 'Why should base classes with virtual functions declare a `virtual` destructor?', opts: ['To speed up stack allocation', 'So deleting a derived object through a base pointer invokes the derived destructor', 'To disable inheritance', 'To allow multiple main() functions'], ans: 1, exp: 'Without a virtual destructor, `delete basePtr` results in undefined behavior and omits derived class cleanup.' }
        ],
        JavaScript: [
            { difficulty: 'Beginner', q: 'What does `===` check compared to `==` in JavaScript?', opts: ['Value only after coercion', 'Reference only', 'Both value and type without type coercion', 'Deep object equality'], ans: 2, exp: 'Strict equality (`===`) compares both value and type with no implicit type conversion.' },
            { difficulty: 'Intermediate', q: 'Which runs first after synchronous JS stack finishes: a `setTimeout(fn, 0)` callback or a resolved `Promise.then(fn)`?', opts: ['setTimeout', 'Promise.then (Microtask Queue)', 'Random order', 'Neither runs'], ans: 1, exp: 'Promise reactions sit in the Microtask Queue, which drains completely before the next Macrotask (`setTimeout`).' },
            { difficulty: 'Advanced', q: 'How do closures preserve access to outer variables after the outer function returns?', opts: ['Variables are copied into localStorage', 'Inner functions retain a lexical environment reference to outer bindings', 'JS prevents returning functions', 'Using `eval()` automatically'], ans: 1, exp: 'Functions capture a reference to their enclosing lexical scope, keeping referenced variables alive as long as the inner function is reachable.' }
        ],
        HTML: [
            { difficulty: 'Beginner', q: 'Which HTML attribute improves accessibility and pairs `<label>` directly with an `<input>`?', opts: ['name', 'class', 'for (matching input id)', 'placeholder'], ans: 2, exp: 'Setting `<label for="email">` paired with `<input id="email">` links them for screen readers and click focus.' },
            { difficulty: 'Intermediate', q: 'Which element best represents a self-contained composition like a blog post or news card?', opts: ['<div>', '<article>', '<span>', '<section>'], ans: 1, exp: '`<article>` semantically represents independent, self-contained reusable content.' },
            { difficulty: 'Advanced', q: 'What does `aria-live="polite"` announce to assistive technology?', opts: ['Blocks all user input', 'Announces dynamic DOM updates when the user is idle without interrupting speech', 'Turns off screen readers', 'Submits forms automatically'], ans: 1, exp: '`aria-live="polite"` notifies screen readers of status/toast changes once the current announcement finishes.' }
        ],
        CSS: [
            { difficulty: 'Beginner', q: 'In the CSS Box Model, which property controls space *inside* an element border?', opts: ['margin', 'padding', 'gap', 'outline'], ans: 1, exp: '`padding` adds space between content and border; `margin` adds space outside the border.' },
            { difficulty: 'Intermediate', q: 'What does `min-width: 0` fix inside a CSS Flexbox or Grid child containing long text with `truncate`?', opts: ['Changes font-size to 0', 'Allows the flex/grid child to shrink smaller than its minimum intrinsic content width', 'Centers the text vertically', 'Removes margins'], ans: 1, exp: 'Flex/Grid items default to `min-width: auto`, which blocks overflow truncation unless `min-width: 0` is applied.' },
            { difficulty: 'Advanced', q: 'What creates a new CSS stacking context automatically?', opts: ['`display: block`', '`position: relative; z-index: 1` or `opacity < 1` or `transform`', '`color: red`', '`margin: auto`'], ans: 1, exp: 'Positioned elements with numeric `z-index`, `transform`, `filter`, or `opacity` less than 1 create a new stacking context.' }
        ],
        React: [
            { difficulty: 'Beginner', q: 'Why does React require a unique, stable `key` prop when rendering lists?', opts: ['For CSS styling', 'To track element identity cleanly across re-renders during reconciliation', 'To encrypt state', 'To improve network speed'], ans: 1, exp: 'Stable keys let React identify which items changed, moved, or were removed without corrupting local item state.' },
            { difficulty: 'Intermediate', q: 'What is the purpose of returning a cleanup function from `useEffect`?', opts: ['To re-trigger initial render', 'To unsubscribe timers, listeners, or abort fetches before re-running or unmounting', 'To clear localStorage', 'To prevent JSX compilation'], ans: 1, exp: 'React executes the cleanup function before running the next effect or unmounting the component to prevent memory leaks.' },
            { difficulty: 'Advanced', q: 'When does calling `setState(prev => prev + 1)` matter compared to `setState(count + 1)`?', opts: ['Never', 'When multiple updates queue inside the same event/async batch', 'Only in class components', 'Only during server rendering'], ans: 1, exp: 'Functional state updates read the latest queued state rather than a stale closure snapshot.' }
        ],
        SQL: [
            { difficulty: 'Beginner', q: 'Which SQL clause filters groups *after* `GROUP BY` aggregation?', opts: ['WHERE', 'HAVING', 'ORDER BY', 'DISTINCT'], ans: 1, exp: '`WHERE` filters rows before grouping; `HAVING` filters grouped rows after aggregate functions run.' },
            { difficulty: 'Intermediate', q: 'What does a `LEFT JOIN` return when a row in the left table has no match in the right table?', opts: ['Drops the row', 'Throws an error', 'Keeps the left row with NULL values for right-table columns', 'Duplicates the entire table'], ans: 2, exp: '`LEFT JOIN` preserves all left-table rows and pads unmatched right columns with `NULL`.' },
            { difficulty: 'Advanced', q: 'Which prevents SQL injection reliably when building backend queries?', opts: ['Removing quotes with replace()', 'Parameterized queries / prepared statements', 'Client-side regex only', 'Base64 encoding inputs'], ans: 1, exp: 'Parameterized queries separate SQL structure from bound parameter values so inputs cannot alter query syntax.' }
        ],
        'Data Structures': [
            { difficulty: 'Beginner', q: 'Which data structure follows LIFO (Last-In, First-Out) order?', opts: ['Queue', 'Stack', 'Min-Heap', 'Linked List'], ans: 1, exp: 'A Stack pushes and pops from the top, operating in LIFO order.' },
            { difficulty: 'Intermediate', q: 'What data structure guarantees O(log n) insertion and O(1) peek for the smallest element?', opts: ['Min-Heap / Priority Queue', 'Unsorted Array', 'Singly Linked List', 'Stack'], ans: 0, exp: 'Binary Min-Heaps store the minimum at index 0 (O(1) peek) and restore heap order in O(log n) on push/pop.' },
            { difficulty: 'Advanced', q: 'Why does a Trie excel over a hash map for autocomplete prefix queries?', opts: ['Zero memory usage', 'Supports traversing all words matching a k-char prefix in O(k + output)', 'Faster arithmetic', 'Built into JSON'], ans: 1, exp: 'Hash maps require O(1) exact matches, whereas a Trie directly groups shared prefixes along tree paths.' }
        ],
        Algorithms: [
            { difficulty: 'Beginner', q: 'What prerequisite must hold before Binary Search works on an array?', opts: ['Even length', 'Elements must be sorted in monotonic order', 'Positive numbers only', 'No duplicates allowed'], ans: 1, exp: 'Binary Search halves the search range cleanly only when elements are sorted.' },
            { difficulty: 'Intermediate', q: 'Which traversal yields shortest paths in an *unweighted* graph?', opts: ['DFS', 'BFS (Breadth-First Search)', 'Preorder', 'Bellman-Ford'], ans: 1, exp: 'BFS explores vertices level-by-level by edge distance, finding the fewest-edge path first.' },
            { difficulty: 'Advanced', q: 'When is Dynamic Programming applicable cleanly?', opts: ['Only on trees', 'Optimal substructure and overlapping subproblems', 'Randomized inputs only', 'Zero base cases'], ans: 1, exp: 'DP caches subproblem results so overlapping subproblems are computed once instead of exponentially.' }
        ],
        'Computer Networks': [
            { difficulty: 'Beginner', q: 'What HTTP status code category indicates a client-side request error (e.g., 401, 404)?', opts: ['2xx', '3xx', '4xx', '5xx'], ans: 2, exp: '4xx status codes denote client errors (unauthorized, not found, bad payload); 5xx denotes server errors.' },
            { difficulty: 'Intermediate', q: 'How many packets/messages form the classic TCP connection establishment handshake?', opts: ['2 (SYN, ACK)', '3 (SYN, SYN-ACK, ACK)', '4 (FIN, ACK, SYN, RST)', '1'], ans: 1, exp: 'TCP establishes reliable bidirectional sequence state via the 3-way handshake: SYN -> SYN-ACK -> ACK.' },
            { difficulty: 'Advanced', q: 'Why is TLS important even when API payloads are small JSON strings?', opts: ['Compresses PNG images', 'Provides confidentiality, server authenticity via certificates, and tamper detection', 'Replaces DNS completely', 'Fixes SQL queries'], ans: 1, exp: 'TLS encrypts traffic in transit, prevents MITM eavesdropping/modification, and verifies server identity.' }
        ],
        'Operating Systems': [
            { difficulty: 'Beginner', q: 'What is the main distinction between a Process and a Thread?', opts: ['Threads have separate virtual address spaces by default', 'Threads share the parent process memory/heap space while keeping separate stacks/registers', 'Processes cannot use CPU cores', 'They are identical'], ans: 1, exp: 'Processes isolate address spaces; threads within one process share heap/code memory cleanly.' },
            { difficulty: 'Intermediate', q: 'Which condition is NOT one of the 4 Coffman conditions required for Deadlock?', opts: ['Mutual Exclusion', 'Hold and Wait', 'Preemption Allowed', 'Circular Wait'], ans: 2, exp: 'Deadlock requires *No Preemption* (alongside Mutual Exclusion, Hold and Wait, and Circular Wait).' },
            { difficulty: 'Advanced', q: 'What role does the TLB (Translation Lookaside Buffer) play in virtual memory?', opts: ['Stores GPU textures', 'Caches recent virtual-to-physical page translations in hardware', 'Replaces RAM completely', 'Schedules network packets'], ans: 1, exp: 'The TLB speeds up address translation by avoiding multi-level page table walks on every memory reference.' }
        ],
        DBMS: [
            { difficulty: 'Beginner', q: 'What does the "I" stand for in ACID database transactions?', opts: ['Indexing', 'Isolation', 'Integration', 'Inheritance'], ans: 1, exp: 'ACID = Atomicity, Consistency, Isolation, Durability.' },
            { difficulty: 'Intermediate', q: 'Which normal form eliminates partial dependencies on a composite primary key?', opts: ['1NF', '2NF', '3NF', 'Unnormalized'], ans: 1, exp: 'Second Normal Form (2NF) requires 1NF and no non-key attribute depending on only *part* of a composite key.' },
            { difficulty: 'Advanced', q: 'Why does adding many unnecessary B-Tree indexes slow down heavy INSERT/UPDATE workloads?', opts: ['Indexes prevent SELECT queries', 'Every write must also maintain and rebalance each affected index structure', 'B-Trees cannot store integers', 'Databases limit indexes to 1 per table'], ans: 1, exp: 'While indexes speed up reads, every insert/update/delete incurs extra write amplification across each maintained index.' }
        ]
    };

    // Mock Interview Categories (14 Tracks)
    const INTERVIEW_BANK = {
        HR: [
            { difficulty: 'Beginner', q: 'Walk me through your background and what drew you toward this role right now.', signals: ['background', 'role', 'project', 'team', 'goal', 'experience'], followUp: 'Which accomplishment from the last 12 months best shows how you operate day to day?' },
            { difficulty: 'Intermediate', q: 'Tell me about a time you received critical feedback. How did you respond?', signals: ['feedback', 'action', 'improved', 'learned', 'team', 'result'], followUp: 'What concrete habit did you keep after that situation?' }
        ],
        Technical: [
            { difficulty: 'Intermediate', q: 'Explain the end-to-end architecture of a system or project you built from client request down to persistence.', signals: ['api', 'database', 'schema', 'auth', 'latency', 'cache', 'error', 'tradeoff'], followUp: 'If request volume increased 10x tomorrow, which component breaks first and why?' },
            { difficulty: 'Advanced', q: 'Describe a production or complex bug you diagnosed. How did you isolate root cause?', signals: ['logs', 'reproduce', 'root cause', 'fix', 'test', 'regression', 'monitoring'], followUp: 'What safeguard did you add so the same bug class could not recur silently?' }
        ],
        Coding: [
            { difficulty: 'Intermediate', q: 'How would you design and test a rate limiter or deduplication filter for incoming API requests?', signals: ['sliding', 'window', 'token', 'hash', 'complexity', 'edge', 'concurrency', 'ttl'], followUp: 'What edge cases or race conditions happen under concurrent requests?' },
            { difficulty: 'Beginner', q: 'Explain how you approach validating untrusted inputs and handling partial failures cleanly in code.', signals: ['validate', 'schema', 'sanitize', 'error', 'status', 'retry', 'test'], followUp: 'How would you unit-test boundary conditions without mocking away real bugs?' }
        ],
        Behavioral: [
            { difficulty: 'Intermediate', q: 'Describe a disagreement with a teammate or stakeholder over technical direction and how you resolved it.', signals: ['situation', 'tradeoff', 'listen', 'data', 'aligned', 'outcome'], followUp: 'Looking back, would you handle any part of that alignment conversation differently?' },
            { difficulty: 'Beginner', q: 'Tell me about a tight deadline where scope or priorities changed mid-way.', signals: ['scope', 'prioritized', 'communicated', 'delivered', 'tradeoff', 'result'], followUp: 'How did you keep quality standards intact when cutting scope?' }
        ],
        'Project-Based': [
            { difficulty: 'Intermediate', q: 'Pick the flagship project on your resume. Why did you choose its stack and data model?', signals: ['stack', 'database', 'tradeoff', 'user', 'performance', 'alternative'], followUp: 'Which feature took the longest to build reliably and why?' }
        ],
        'Resume-Based': [
            { difficulty: 'Beginner', q: 'Connect your top resume bullets directly to the responsibilities of your target position.', signals: ['experience', 'skill', 'impact', 'delivered', 'built', 'measured'], followUp: 'Which metric on your resume are you most proud of and how was it measured?' }
        ],
        'Full Stack': [
            { difficulty: 'Intermediate', q: 'How do authentication cookies, CSRF tokens, CORS, and backend validation work together in a web app?', signals: ['httponly', 'cookie', 'csrf', 'cors', 'validate', 'origin', 'token'], followUp: 'Why is client-side validation alone never enough for security?' }
        ],
        Java: [
            { difficulty: 'Intermediate', q: 'Compare `HashMap`, `ConcurrentHashMap`, and `TreeMap`, and when each is preferred.', signals: ['bucket', 'lock', 'thread', 'sorted', 'null', 'o(1)', 'o(log n)'], followUp: 'How does overriding `equals` without `hashCode` break hash-based collections?' }
        ],
        Python: [
            { difficulty: 'Intermediate', q: 'Explain Python generators, decorators, and how the GIL affects CPU-bound vs I/O-bound workloads.', signals: ['yield', 'memory', 'wrapper', 'gil', 'threading', 'multiprocessing', 'async'], followUp: 'When would you choose `asyncio` vs `multiprocessing`?' }
        ],
        'C & C++': [
            { difficulty: 'Intermediate', q: 'Contrast stack vs heap allocation, RAII, and smart pointers (`unique_ptr` vs `shared_ptr`).', signals: ['stack', 'heap', 'destructor', 'raii', 'ownership', 'leak', 'cycle'], followUp: 'How does `std::weak_ptr` solve reference cycles?' }
        ],
        JavaScript: [
            { difficulty: 'Beginner', q: 'Explain the JavaScript Event Loop, call stack, microtasks, and common async pitfalls.', signals: ['stack', 'microtask', 'promise', 'macrotask', 'settimeout', 'async', 'await'], followUp: 'How do you prevent stale closures or unhandled promise rejections?' }
        ],
        React: [
            { difficulty: 'Intermediate', q: 'How do React reconciliation keys, `useEffect` dependencies, and memoization prevent wasted renders?', signals: ['key', 'virtual', 'effect', 'cleanup', 'dependency', 'memo', 'state'], followUp: 'When can overuse of `useMemo` or `useCallback` hurt readability without real benefit?' }
        ],
        SQL: [
            { difficulty: 'Intermediate', q: 'Compare `INNER JOIN`, `LEFT JOIN`, window functions (`ROW_NUMBER`), and B-Tree index tradeoffs.', signals: ['join', 'null', 'partition', 'order', 'index', 'write', 'select'], followUp: 'How do you diagnose a slow SQL query using `EXPLAIN`?' }
        ],
        'Data Structures & Algorithms': [
            { difficulty: 'Advanced', q: 'Compare hash tables, balanced trees, heaps, and BFS vs DFS across practical engineering scenarios.', signals: ['complexity', 'hash', 'heap', 'bfs', 'dfs', 'shortest', 'memory'], followUp: 'When do worst-case bounds matter more than average complexity?' }
        ]
    };

    // Multilingual Translations (English, Hindi, Bengali)
    const UI_TRANSLATIONS = {
        en: {
            nav: {
                dashboard: 'Dashboard',
                resumes: 'My Resumes',
                builder: 'Resume Builder',
                doctor: 'AI Resume Doctor',
                matcher: 'JD Matcher',
                coverLetter: 'Cover Letter Studio',
                interview: 'AI Mock Interview',
                gaps: 'Career Gap Analyzer',
                quiz: 'Skill Assessment',
                portfolio: 'Portfolio Generator',
                tracker: 'Job Tracker',
                analytics: 'Career Analytics',
                settings: 'Settings',
                help: 'Help & Support'
            },
            steps: { profile: 'Profile', summary: 'Summary', experience: 'Experience', education: 'Education', projects: 'Projects', extras: 'Extras' },
            labels: {
                editorTitle: 'Resume Editor',
                greet: 'Dear',
                welcomeTitle: 'Career Command Center',
                language: 'Interface & Document Language',
                disclaimer: 'Deterministic rule engine runs 100% locally in browser; external LLM is only called when explicitly configured on backend.'
            }
        },
        hi: {
            nav: {
                dashboard: 'डैशबोर्ड',
                resumes: 'मेरे रेज़्यूमे',
                builder: 'रेज़्यूमे बिल्डर',
                doctor: 'AI रेज़्यूमे डॉक्टर',
                matcher: 'जॉब मिलान (JD)',
                coverLetter: 'कवर लेटर स्टूडियो',
                interview: 'मॉक इंटरव्यू',
                gaps: 'करियर गैप विश्लेषण',
                quiz: 'कौशल मूल्यांकन',
                portfolio: 'पोर्टफोलियो जनरेटर',
                tracker: 'जॉब ट्रैकर',
                analytics: 'करियर एनालिटिक्स',
                settings: 'सेटिंग्स',
                help: 'सहायता और समर्थन'
            },
            steps: { profile: 'प्रोफ़ाइल', summary: 'सारांश', experience: 'अनुभव', education: 'शिक्षा', projects: 'प्रोजेक्ट्स', extras: 'अतिरिक्त' },
            labels: {
                editorTitle: 'रेज़्यूमे एडिटर',
                greet: 'प्रिय',
                welcomeTitle: 'करियर कमांड सेंटर',
                language: 'इंटरफ़ेस और दस्तावेज़ भाषा',
                disclaimer: 'स्थानीय विश्लेषण इंजन पूरी तरह आपके ब्राउज़र में चलता है; बाहरी AI केवल सर्वर कॉन्फ़िगरेशन होने पर उपयोग होता है।'
            }
        },
        bn: {
            nav: {
                dashboard: 'ড্যাশবোর্ড',
                resumes: 'আমার রিজিউমে',
                builder: 'রিজিউমে বিল্ডার',
                doctor: 'AI রিজিউমে ডক্টর',
                matcher: 'জব ম্যাচিং (JD)',
                coverLetter: 'কভার লেটার স্টুডিও',
                interview: 'মক ইন্টারভিউ',
                gaps: 'ক্যারিয়ার গ্যাপ অ্যানালাইজার',
                quiz: 'দক্ষতা মূল্যায়ন',
                portfolio: 'পোর্টফোলিও জেনারেটর',
                tracker: 'জব ট্র্যাকার',
                analytics: 'ক্যারিয়ার অ্যানালিটিক্স',
                settings: 'সেটিংস',
                help: 'সহায়তা ও সাপোর্ট'
            },
            steps: { profile: 'প্রোফাইল', summary: 'সারসংক্ষেপ', experience: 'অভিজ্ঞতা', education: 'শিক্ষা', projects: 'প্রকল্প', extras: 'অতিরিক্ত' },
            labels: {
                editorTitle: 'রিজিউমে এডিটর',
                greet: 'প্রিয়',
                welcomeTitle: 'ক্যারিয়ার কমান্ড সেন্টার',
                language: 'ইন্টারফেস ও ডকুমেন্ট ভাষা',
                disclaimer: 'লোকাল অ্যানালাইসিস সম্পূর্ণ আপনার ব্রাউজারে চলে; এক্সটার্নাল AI শুধুমাত্র ব্যাকএন্ড কনফিগার করা থাকলে ব্যবহৃত হয়।'
            }
        }
    };

    const HELP_DOCS = [
        {
            id: 'getting-started',
            title: 'Getting Started in 3 Minutes',
            icon: 'fa-rocket',
            body: '1) Pick Fresher or Experienced in the Resume Builder. 2) Enter your personal info or click Start/Import -> Upload .pdf/.docx to auto-fill from an existing CV. 3) Choose from 32 live A4 templates and verify completeness using AI Resume Doctor before exporting Vector PDF or DOCX.'
        },
        {
            id: 'ats-truth',
            title: 'How Applicant Tracking Systems (ATS) Actually Work',
            icon: 'fa-shield-halved',
            body: 'No numerical score from any resume website can guarantee passing a specific employer ATS because Greenhouse, Lever, Workday, iCIMS, and Taleo parse fields differently. Use clean standard headings ("Work Experience", "Education", "Skills"), selectable text via Vector PDF or DOCX, avoid text baked inside images, and only list skills you can genuinely explain in an interview.'
        },
        {
            id: 'exports',
            title: 'PDF, Vector PDF, DOCX, PNG & HTML Export Guide',
            icon: 'fa-file-export',
            body: 'Download PDF uses crisp canvas snapshots for guaranteed pixel fidelity across 32 styles. Vector PDF (Ctrl+P -> Save as PDF) preserves true selectable text for strict ATS portals. Download DOCX creates a standard editable Word .docx file. Web Portfolio (.html) exports a responsive interactive standalone page.'
        },
        {
            id: 'privacy-security',
            title: 'Privacy, Local-First Storage & Data Controls',
            icon: 'fa-lock',
            body: 'By default all resumes, cover letters, quizzes, and application tracker items stay locally in your browser IndexedDB / localStorage. External requests happen only if you explicitly trigger GitHub repository fetching or sign into an optional Flask backend with Cloud Sync. Use Settings -> Export All Data or Wipe Local Storage anytime.'
        },
        {
            id: 'shortcuts',
            title: 'Keyboard Shortcuts',
            icon: 'fa-keyboard',
            body: 'Ctrl/Cmd + S: Save resume snapshot • Ctrl/Cmd + P: Print / Vector PDF • Ctrl/Cmd + Z: Undo • Ctrl/Cmd + Y: Redo • Escape: Close active modal.'
        }
    ];

    global.CAREER_PLATFORM_DATA = {
        CAREER_ROLES,
        SKILL_QUIZZES,
        INTERVIEW_BANK,
        UI_TRANSLATIONS,
        HELP_DOCS
    };
})(typeof window !== 'undefined' ? window : globalThis);
