'use client';
// Chat screen for the rule-based assistant (core/assistant.ts). It runs on the device, uses only
// the journal's own data, and makes no network requests.
import { useEffect, useRef, useState } from 'react';
import { answerQuestion } from '../core/assistant.ts';
import { Icon } from './icons.tsx';
import { Md } from './Md.tsx';
import { useStore } from './store.tsx';

export interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

const QUICK = ['Show my checklist and rules', 'Why did I lose my last trade?', 'Which strategy performs best?', 'Did I break my rules?', 'How do my emotions affect results?', 'Summary of this week', 'Give me feedback'];

export function AssistantTab({ messages, setMessages }: { messages: ChatMessage[]; setMessages: (f: (m: ChatMessage[]) => ChatMessage[]) => void }) {
  const store = useStore();
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [messages.length]);

  const ask = (q: string) => {
    const question = q.trim();
    if (!question) return;
    const reply = answerQuestion(question, { strategies: store.strategies, trades: store.trades, selectedStrategyId: store.selectedStrategyId });
    setMessages((m) => [...m, { role: 'user', text: question }, { role: 'assistant', text: reply }]);
    setText('');
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Rule-based assistant. It runs on your device and answers only from your own strategies and trades. It is not an AI model and sends nothing anywhere.</p>
      <div className="space-y-3">
        {messages.map((m, i) => (
          <div key={i} className="card" style={m.role === 'user' ? { background: 'var(--brand)', color: 'var(--on-brand)', borderColor: 'var(--brand)', marginLeft: 40, borderRadius: '20px 20px 6px 20px' } : { marginRight: 24, borderRadius: '20px 20px 20px 6px' }}>
            {m.role === 'user' ? <p>{m.text}</p> : <Md text={m.text} />}
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="flex flex-wrap gap-2">
        {QUICK.map((q) => <button type="button" key={q} className="chip" onClick={() => ask(q)}>{q}</button>)}
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
        <input className="input" value={text} placeholder="Ask about your trading..." onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="btn btn-primary icon-btn" aria-label="Ask"><Icon name="arrow" size={20} strokeWidth={2.4} /></button>
      </form>
    </div>
  );
}
