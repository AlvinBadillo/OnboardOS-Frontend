'use client';

import { CreateTemplateTaskPayload } from '../../types';

type TemplateTaskEditorProps = {
  tasks: CreateTemplateTaskPayload[];
  onChange: (tasks: CreateTemplateTaskPayload[]) => void;
  prefix: string;
};

const defaultTask = (): CreateTemplateTaskPayload => ({
  name: '',
  description: '',
  is_mandatory: true,
  requires_approval: false,
  requires_attachment: false,
});

export default function TemplateTaskEditor({ tasks, onChange, prefix }: TemplateTaskEditorProps) {
  function removeTask(index: number) {
    if (tasks.length <= 1) return;
    onChange(tasks.filter((_, taskIndex) => taskIndex !== index));
  }

  return (
    <div className="stack-sm">
      {tasks.map((task, index) => (
        <div key={`${prefix}-${index}`} className="panel subtle">
          <div className="inline-actions spread">
            <p className="row-title">Task {index + 1}</p>
            {tasks.length > 1 ? (
              <button type="button" className="button button-ghost" onClick={() => removeTask(index)}>
                Remove Task
              </button>
            ) : null}
          </div>
          <div className="grid-2">
            <label className="field">
              <span>Task Name</span>
              <input
                required
                value={task.name || ''}
                onChange={(event) => {
                  const copy = [...tasks];
                  copy[index] = { ...task, name: event.target.value };
                  onChange(copy);
                }}
              />
            </label>
            <label className="field">
              <span>Task Description</span>
              <textarea
                rows={3}
                value={task.description || ''}
                onChange={(event) => {
                  const copy = [...tasks];
                  copy[index] = { ...task, description: event.target.value };
                  onChange(copy);
                }}
              />
            </label>
            <div className="checkbox-row">
              <label><input type="checkbox" checked={task.is_mandatory ?? true} onChange={(event) => {
                const copy = [...tasks];
                copy[index] = { ...task, is_mandatory: event.target.checked };
                onChange(copy);
              }} /> Mandatory</label>
              <label><input type="checkbox" checked={task.requires_approval ?? false} onChange={(event) => {
                const copy = [...tasks];
                copy[index] = { ...task, requires_approval: event.target.checked };
                onChange(copy);
              }} /> Requires Approval</label>
              <label><input type="checkbox" checked={task.requires_attachment ?? false} onChange={(event) => {
                const copy = [...tasks];
                copy[index] = { ...task, requires_attachment: event.target.checked };
                onChange(copy);
              }} /> Requires Attachment</label>
            </div>
          </div>
        </div>
      ))}

      <div className="inline-actions">
        <button type="button" className="button button-secondary" onClick={() => onChange([...tasks, defaultTask()])}>Add Task</button>
      </div>
    </div>
  );
}
