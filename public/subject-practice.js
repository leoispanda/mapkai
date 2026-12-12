// Small, public presets shared by the learner page and the tool that opens it.
(() => {
  const presets = [
    {
      field: '0411', story: '0411-accrual-accounting', framework: 'coso-internal-control',
      name: { en: 'COSO Internal Control', zh: 'COSO 内部控制' },
      why: {
        en: 'Use the framework to check what evidence a reporting process needs.',
        zh: '用这个框架检查财务报告流程需要哪些凭据。',
      },
      speaking: {
        en: 'I want to practise explaining accrual accounting in English. Help me explain why a dressmaker can have the cash before she has finished the work. Ask me for an example from a different business.',
        zh: '我想用英语练习解释权责发生制。请问我，为什么裁缝可能已经收款，工作却还没有完成。再请我举一个来自其他行业的例子。',
      },
      pdc: {
        en: 'A dressmaker gets deposits before finishing alterations. Should the team use its weekly cash report to decide whether to take more orders, or pair it with a record of what has been delivered? What evidence and checks would make that decision more reliable?',
        zh: '裁缝在改衣完成前会收到预付款。团队要决定是否多接订单，应只用每周现金报告，还是同时核对已交付的工作？哪些凭据和检查能让这个决定更可靠？',
      },
    },
    {
      field: '0413', story: '0413-principal-agent-problem', framework: 'balanced-scorecard',
      name: { en: 'Balanced Scorecard', zh: '平衡计分卡' },
      why: {
        en: 'Compare delivery speed with quality and customer outcomes when setting targets.',
        zh: '设定绩效目标时，同时看交付速度、质量和客户结果。',
      },
      speaking: {
        en: 'I want to practise explaining the principal-agent problem in English. Help me explain how a supplier can meet a delivery deadline while disappointing the shop that placed the order. Ask what I would measure alongside delivery speed.',
        zh: '我想用英语练习解释委托代理问题。请问我，供应商为什么按时交货，却还是让下单的商店失望。再问我除了交付速度，还会关注什么。',
      },
      pdc: {
        en: 'A bookshop orders bags from a supplier. The bags arrive on time but shrink after washing. Should the next contract add a wash test before accepting the shipment, or focus on a supplier warranty? Compare the cost of the checks and the incentives each option creates.',
        zh: '书店向供应商订了一批布袋，布袋准时交货，洗后却缩水。下次合同应该把洗涤测试列为验收条件，还是主要依靠供应商的质量保证？请比较两种做法的检查成本和各自带来的激励。',
      },
    },
  ];

  function fromHash(hash, tool, language) {
    if (tool !== 'pdc' && tool !== 'speaking') return '';
    const match = /^#practice=(\d{4}-[a-z0-9-]+)$/.exec(hash);
    const preset = match && presets.find(item => item.story === match[1]);
    return preset ? preset[tool][language === 'zh' ? 'zh' : 'en'] : '';
  }

  globalThis.MapKAISubjectPractice = { presets, fromHash };
})();
