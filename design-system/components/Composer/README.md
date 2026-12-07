# Composer

Multiline capture box with attach, dictate and send — used for "Close the day" and the Brain "Mind dump".

**Consumer provides:** `placeholder`, `onSubmit(text)`, `onDictate`, `hint`, `rows`; `onAttach={false}` hides attach.

- Sits on `panel-2` inside a card; focus turns the border `accent`. Send stays disabled until there is text, then fills `accent`.
- Placeholder is the question itself ("How was today?", "Mind dump — thoughts, notes, tasks, anything").
