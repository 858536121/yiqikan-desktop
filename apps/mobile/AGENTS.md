# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code.

## Shared UI

For new app actions and choice sheets, start with `AppButton`, `AppIconButton`, `AppActionRow`, `AppActionSheet`, and `AppModalKeyboardView` in `src/components/app/app-ui.tsx`. Their control colors live in `src/theme/colors.ts`. Keep one visually primary action per action group. Any `<Modal>` containing a `TextInput` MUST wrap its content in `AppModalKeyboardView` (do not hand-roll `KeyboardAvoidingView` with `behavior={Platform.OS === 'ios' ? 'padding' : undefined}`, because Android `<Modal>` dialogs do not inherit `adjustResize`). In the watching tab, use the playback slot in `BrowserToolbar` for temporary actions that replace playback controls, such as saving to a watchlist.
