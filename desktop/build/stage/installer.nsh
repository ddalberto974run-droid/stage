; LivLiv Stage keeps its settings, keys and projects in %APPDATA%\LivLiv Stage (desktop/src/config.ts), whatever the
; product name of a build. The uninstaller's own --delete-app-data removes the folders named after the app; this removes
; that one by its own name when the app data goes (never on an update).
; Stage's webcam goes with it (src/cameraInstall.ts): its registration for this user, 64-bit and 32-bit, and its files; one
; that an app still has open goes as Windows starts again.
!macro forgetCamera VIEW
  SetRegView ${VIEW}
  DeleteRegKey HKCU "Software\Classes\CLSID\{5B7728FF-7893-4B22-8D32-DB0BC9DC6262}"
  DeleteRegKey HKCU "Software\Classes\CLSID\{860BB310-5D01-11D0-BD3B-00A0C911CE86}\Instance\{5B7728FF-7893-4B22-8D32-DB0BC9DC6262}"
!macroend
!macro customUnInstall
  ${ifNot} ${isUpdated}
    !insertmacro forgetCamera 64
    !insertmacro forgetCamera 32
    SetRegView lastused
    RMDir /r /REBOOTOK "$LOCALAPPDATA\LivLiv\Stage Camera"
    RMDir "$LOCALAPPDATA\LivLiv"
    StrCpy $R2 "0"
    ${GetParameters} $R0
    ClearErrors
    ${GetOptions} $R0 "--delete-app-data" $R1
    ${ifNot} ${Errors}
      StrCpy $R2 "1"
    ${endIf}
    !ifdef DELETE_APP_DATA_ON_UNINSTALL
      StrCpy $R2 "1"
    !endif
    ${if} $R2 == "1"
      ${if} $installMode == "all"
        SetShellVarContext current
      ${endif}
      RMDir /r "$APPDATA\LivLiv Stage"
      ${if} $installMode == "all"
        SetShellVarContext all
      ${endif}
    ${endif}
  ${endif}
!macroend
