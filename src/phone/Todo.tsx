import { useState, type ReactNode } from 'react';
import { useStore } from '../core/store';
import { useToday } from '../core/useToday';
import * as data from '../todo/data';
import { groups, type Task } from '../todo/logic';
import { QuickAdd, Row, Section, TaskForm } from '../todo/Screen';
import { Panel } from '../ui/parts';

export function Todo({ light }: { light: ReactNode }) {
  useStore();
  const now = useToday();
  const [open, setOpen] = useState<Task | null>(null);
  const lists = data.lists();
  const g = groups(data.tasks(), now);
  const rows = (tasks: Task[], steps = false) => tasks.map((t) => <Row key={t.id} task={t} lists={lists} now={now} steps={steps} edit={() => setOpen(t)} />);
  return (
    <>
      <header className="top"><h1>To do</h1>{light}</header>
      <QuickAdd lists={lists} now={now} phone />
      <Panel>
        <Section title="Today" side={g.today.length > 0 && `${g.today.filter((t) => t.done).length} of ${g.today.length} done`}>
          {g.today.length ? rows(g.today, true) : <p className="empty">Nothing due today.</p>}
        </Section>
      </Panel>
      {g.later.length > 0 && <Panel><Section title="Coming up">{rows(g.later)}</Section></Panel>}
      {g.undated.length > 0 && <Panel><Section title="No date">{rows(g.undated)}</Section></Panel>}
      {open && <TaskForm task={open} lists={lists} now={now} onClose={() => setOpen(null)} />}
    </>
  );
}
