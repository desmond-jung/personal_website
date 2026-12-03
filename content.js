/* Everything the laptop's screen shows.
   Edit freely: titles, subtitles, meta (right-aligned), body (paragraphs, auto-wrapped), link (opens on Enter/click).
   An item with `roles` gets its own details page instead: the roles are its subtitle in the list, and each
   role's meta (dates) and body appear on the page. `visual` picks what it shows: craft (the aircraft), oracle (the car and tower), or a figure of dots: gyro, stack, signal, globe or terrain. TODO(desmond): details for each company. */

export const PROFILE = {
  name: 'Desmond Jung',
  prompt: '~/portfolio',
};

export const SECTIONS = [
  {
    title: 'Experience',
    items: [
      {
        title: 'Anduril Industries',
        visual: 'craft',
        roles: [{
          title: 'Production Application Engineer',
          body: [   // TODO(desmond): PLACEHOLDER text, replace with the real thing before this goes live
            '• Own production applications end to end, from factory-floor requirements to hardened, fault-tolerant deployments.',
            '• Orchestrate closed-loop telemetry pipelines that fuse build, test and quality data into a single operational picture.',
            '• Engineer deterministic integrations between manufacturing, supply chain and edge systems for resilient throughput at scale.',
            '• Drive cross-functional root-cause analysis, compressing the loop between signal, decision and fix.',
          ],
        }],
      },
      {
        title: 'Oracle',
        visual: 'oracle',
        roles: [
          {
            title: 'Analytics Software Developer',
            meta: 'From Mar. 2024',   // TODO(desmond): end date
            body: [
              '• Led the end-to-end migration of reporting infrastructure from SAP BusinessObjects to Oracle Cloud: ETL development with Liquibase, SQL data modeling, semantic layer design and report visualization.',
              '• Worked with program managers to turn functional and UI requirements into custom Oracle Analytics Cloud (OAC) reports, verified through engineering testing and data integrity checks.',
              '• Wrote SQL stored procedures to automate recurring data processing such as aggregation and transformation across databases.',
              '• Applied machine learning to improve hospital resource allocation, and explored agentic AI approaches to automate operational workflows.',
            ],
          },
          {
            title: 'Cloud Solutions Engineer',
            meta: 'Jun. 2022 – Mar. 2024',
            body: [
              '• Expanded customer footprint in Oracle Cloud with end-to-end solutions across the Oracle modern data platform, analytics services and cloud infrastructure.',
              '• Built sustainable data and reporting architectures through data integration, data warehousing and SQL.',
              '• Analyzed complex customer datasets in SQL and Excel to deliver visualizations and reporting on real-time insights, predictive analysis and data discrepancies.',
              '• Led conversations with cross-functional stakeholders and decision-makers to understand requirements and present tailored solutions.',
            ],
          },
        ],
      },
      { title: 'Netgear', visual: 'signal', roles: [{ title: 'Data Analyst Intern' }] },
      { title: 'Intrax', visual: 'globe', roles: [{ title: 'Software Developer Intern' }] },
      { title: 'Footprint', visual: 'terrain', roles: [{ title: 'Operations Manager' }] },
    ],
  },
  {
    title: 'Projects',
    items: [
      {
        title: 'This portfolio',
        sub: 'three.js · WebGL · canvas',
        meta: '2026',
        body: ['A real-time 3D desk scene: a MacBook you can spin, and this screen you are reading now.'],
        link: 'https://github.com/desmond-jung/personal_website',
      },
      {
        title: 'Multimodal Deep Learning for Chest X-Ray Diagnosis',
        sub: 'PyTorch · ResNet · EfficientNetV2 · DenseNet · ViT',
        meta: 'In progress',
        body: ['Multimodal models for thoracic disease diagnosis on the NIH ChestX-ray and PadChest datasets (270k+ images), comparing four architectures and several fusion strategies for patient metadata.'],
      },
      {
        title: 'Bitcoin Accumulation',
        sub: 'Python · quantitative modeling',
        meta: '2025',
        body: ['A data-driven Bitcoin accumulation model that uses historical and on-chain signals to set daily investment weights, beating Dollar Cost Averaging across 4,750 rolling one-year windows (81.54% on a Satoshis-per-Dollar metric).'],
      },
      {
        title: 'Futures Trading Analytics Platform',
        sub: 'TypeScript',
        body: ['Tracks trades taken on the Tradovate platform and builds a P&L calendar, collecting extra data for strategy insights.'],
        link: 'https://github.com/desmond-jung/Futures-Trading-Analytics-Platform',
      },
      {
        title: 'Dishcovery',
        sub: 'Python · Flask · data visualization',
        meta: 'Georgia Tech CSE 6242 · Fall 2024',
        body: ['• Full-stack Flask app that builds personalized nutrition plans from health, lifestyle and dietary preferences, with recipe recommendations and grocery lists.', '• End-to-end data pipeline over 230K+ recipes and user interaction records from Kaggle, powering meal planning and interactive visualizations.'],
        link: 'https://github.com/desmond-jung/Dishcovery',
      },
      {
        title: 'Job Insights Agent',
        sub: 'Python',
        meta: '2025',
        body: ['• An autonomous chatbot using agentic AI and OpenAI function calling to deliver personalized job, industry and company insights.', '• Orchestrates workflows that generate and enrich company lists, scrape and parse job postings with BeautifulSoup and LLMs, and store results with error handling and retries.'],
        link: 'https://github.com/desmond-jung/Job-Insights-Agent',
      },
      {
        title: 'Bayesian-GPT',
        sub: 'Jupyter Notebook',
        body: ['Notebook experiments. More on GitHub.'],
        link: 'https://github.com/desmond-jung/Bayesian-GPT',
      },
      {
        title: 'space-comms',
        sub: 'HTML',
        body: ['More on GitHub.'],
        link: 'https://github.com/desmond-jung/space-comms',
      },
    ],
  },
  {
    title: 'Education',
    items: [
      {
        title: 'Georgia Institute of Technology',
        sub: 'M.S. in Analytics · Computational Data Analytics',
        meta: 'Dec. 2025',
        body: ['Coursework includes CSE 6242 Data & Visual Analytics and ISYE 6740 Computational Data Analytics.'],
      },
      {
        title: 'University of California, Santa Cruz',
        sub: 'B.S. Technology and Information Management · Minor in Economics',
        meta: 'Aug. 2018 – Jun. 2022',
        body: ['Bachelor of Science in Technology and Information Management, with a minor in Economics.'],
      },
      {
        title: 'Certifications',
        sub: 'DeepLearning.AI · Oracle Cloud Infrastructure',
        meta: '2022 – 2024',
        body: ['• Machine Learning Specialization, Andrew Ng (DeepLearning.AI, Stanford), Mar. 2024.', '• Oracle Cloud: Data Science, Machine Learning, AI Professional, Generative AI, AI Vector Search, Autonomous Database, OCI Architect Professional.'],
      },
    ],
  },
  {
    title: 'About me',       // TODO(desmond): put this in your own words
    items: [
      {
        title: 'Hi, I’m Desmond',
        sub: 'Software · data · analytics',
        body: [
          'I’m a Production Application Engineer at Anduril Industries. Before that I was at Oracle, first as a Cloud Solutions Engineer and then as an Analytics Software Developer.',
          'I have a master’s in Analytics from Georgia Tech and a bachelor’s in Technology and Information Management from UC Santa Cruz.',
        ],
      },
      {
        title: 'What I’ve been building',
        sub: 'Machine learning · agents · trading tools · this site',
        body: ['Deep learning for chest X-rays, an agent that researches jobs and companies, trading analytics, and the 3D desk you just came in from.'],
      },
    ],
  },
  {
    title: 'Contact',
    items: [
      { title: 'LinkedIn', sub: 'linkedin.com/in/desmond-jung', body: ['Best place to reach me.'], link: 'https://www.linkedin.com/in/desmond-jung/' },
      { title: 'GitHub', sub: 'github.com/desmond-jung', body: ['Code for this site and other projects.'], link: 'https://github.com/desmond-jung' },
    ],
  },
];
