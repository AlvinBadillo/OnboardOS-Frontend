import { defaultTask } from '../_lib/defaults';
import type { TaskDraft } from '../_lib/types';

type TaskEditorProps = {
  tasks: TaskDraft[];
  onChange: (updated: TaskDraft[]) => void;
  prefix: string;
};

export default function TaskEditor({ tasks, onChange, prefix }: TaskEditorProps) {
  return (
    <div className="stack-sm">
      {tasks.map((task, index) => (
        <div className="panel subtle" key={`${prefix}-${index}`}>
          <div className="grid-2">
            <label className="field">
              <span>Task Name</span>
              <input
                required
                value={task.name}
                onChange={(event) => {
                  const updated = [...tasks];
                  updated[index] = { ...task, name: event.target.value };
                  onChange(updated);
                }}
              />
            </label>
            <div className="checkbox-row">
              <label>
                <input
                  type="checkbox"
                  checked={task.is_mandatory}
                  onChange={(event) => {
                    const updated = [...tasks];
                    updated[index] = { ...task, is_mandatory: event.target.checked };
                    onChange(updated);
                  }}
                />
                Mandatory
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={task.requires_approval}
                  onChange={(event) => {
                    const updated = [...tasks];
                    updated[index] = { ...task, requires_approval: event.target.checked };
                    onChange(updated);
                  }}
                />
                Requires Approval
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={task.requires_attachment}
                  onChange={(event) => {
                    const updated = [...tasks];
                    updated[index] = { ...task, requires_attachment: event.target.checked };
                    onChange(updated);
                  }}
                />
                Requires Attachment
              </label>
            </div>
          </div>
          {tasks.length > 1 && (
            <button
              type="button"
              className="button button-ghost"
              onClick={() => onChange(tasks.filter((_, idx) => idx !== index))}
            >
              Remove Task
            </button>
          )}
        </div>
      ))}
      <button type="button" className="button button-secondary" onClick={() => onChange([...tasks, defaultTask()])}>
        Add Task
      </button>
    </div>
  );
}
