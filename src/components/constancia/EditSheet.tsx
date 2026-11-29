import { useRef } from "react";
import { useApp } from "@/lib/app-store";
import { habitCompletion, taskCompletion } from "@/lib/engine";
import { ConfirmDelete } from "./ConfirmDelete";
import { BottomSheet, HabitForm, TaskForm } from "./Forms";

export function EditSheet() {
  const { data, editing, closeEdit, today, deleteTask, deleteHabit } = useApp();
  const focusRef = useRef<HTMLInputElement>(null);
  if (!data || !editing) return null;
  const task = editing.kind === "task" ? data.tasks.find(t => t.id === editing.id) : undefined;
  const habit = editing.kind === "habit" ? data.habits.find(h => h.id === editing.id) : undefined;
  const completion = task ? taskCompletion(data.completions, task.id) : undefined;
  if ((!task && !habit) || (completion && completion.localDay !== today)) return null;
  return (
    <BottomSheet open onOpenChange={open => { if (!open) closeEdit(); }} title={task ? "Editar tarea" : "Editar hábito"} focusRef={focusRef}>
      {task && <>
        <TaskForm key={task.id} task={task} onDone={closeEdit} focusRef={focusRef} />
        <div className="mt-3">
          <ConfirmDelete label="Eliminar tarea" title="¿Eliminar esta tarea?"
            description={`"${task.title}" desaparecerá de Hoy y de su objetivo. ${completion ? "Como la completaste hoy, también se quita ese punto." : "No se puede deshacer."}`}
            onConfirm={() => deleteTask(task.id, closeEdit)} />
        </div>
      </>}
      {habit && <>
        <HabitForm key={habit.id} habit={habit} onDone={closeEdit} focusRef={focusRef} />
        <div className="mt-3">
          <ConfirmDelete label="Eliminar hábito" title="¿Eliminar este hábito?"
            description={`"${habit.title}" dejará de aparecer en Hoy, en Mis hábitos y en su objetivo. Los días que ya completaste conservan sus puntos y tu racha${habitCompletion(data.completions, habit.id, today) ? "; solo se quita el punto de hoy" : ""}.`}
            onConfirm={() => deleteHabit(habit.id, closeEdit)} />
        </div>
      </>}
    </BottomSheet>
  );
}
