# TaskRow

One task with a checkbox, title and a meta line (area tag · source · due).

**Consumer provides:** `title`, `source` (app it lives in), `due` (human date), `overdue`, `focus` (life area), `done` + `onToggle`, optional `trailing` node (e.g. an assignee or menu button).

- Overdue dates turn `danger` and read "Due 6 May" — never show a raw year unless it isn't this year.
- Completing a row strikes it through and fades to `ink-3`; remove it from the list after ~2s with an Undo toast.
- Put rows in `Card list`; show at most 5 on Today, then "View all".
