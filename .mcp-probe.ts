type LoggerMessage = { progress?: number };
let workerPromise: Promise<Worker> | null = null;
const first = result.data.text ?? '';
const table: Record<string, string> = {};
const label = table[status] ?? (lang === 'zh' ? '正在处理' : 'Working');
