; Additions to Tauri's installer for Dogear (bundle.windows.nsis.installerHooks in
; tauri.conf.json). The way it works is shikoko/tributary's, which it's ported from.
;
; The installer and uninstall.exe carry the app's icon (installerIcon and uninstallerIcon
; there), not NSIS's: Windows shows it when it asks an administrator to let one run, for an
; install for everyone.

; An AI's program keeps its own Dogear running for as long as its session lasts (`dogear.exe
; mcp`), and doesn't start it again when it's closed. Windows can't replace a program that's
; running, but it can move it. So an update moves it to `in-use`, where it goes on, and puts the
; new one in its place, for the next session. Dogear itself has quit before an update starts.
; The installer only closes what runs from `dogear.exe`, so it leaves the moved one alone.
;
; What listens while you talk is only Dogear's own, and has nothing to go on for. It's closed.
!macro NSIS_HOOK_PREINSTALL
  !insertmacro CheckIfAppIsRunning "$INSTDIR\dogear-hear.exe" "${PRODUCTNAME}"
  ; From the updates before. The ones still running can't be deleted, and stay.
  Delete "$INSTDIR\in-use\dogear-*.exe"
  ${If} $UpdateMode = 1
  ${AndIf} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    CreateDirectory "$INSTDIR\in-use"
    StrCpy $0 1
    ${DoWhile} ${FileExists} "$INSTDIR\in-use\dogear-$0.exe"
      IntOp $0 $0 + 1
    ${Loop}
    Rename "$INSTDIR\${MAINBINARYNAME}.exe" "$INSTDIR\in-use\dogear-$0.exe"
    ; It only stays if it's running.
    Delete "$INSTDIR\in-use\dogear-$0.exe"
  ${EndIf}
  RMDir "$INSTDIR\in-use"
  ClearErrors
!macroend

; Uninstalling closes those too, as it closes Dogear.
Var InUseSearch
Var InUseName
!macro NSIS_HOOK_PREUNINSTALL
  FindFirst $InUseSearch $InUseName "$INSTDIR\in-use\dogear-*.exe"
  ${DoWhile} $InUseName != ""
    !insertmacro CheckIfAppIsRunning "$INSTDIR\in-use\$InUseName" "${PRODUCTNAME}"
    Delete "$INSTDIR\in-use\$InUseName"
    FindNext $InUseSearch $InUseName
  ${Loop}
  FindClose $InUseSearch
  RMDir "$INSTDIR\in-use"
  !insertmacro CheckIfAppIsRunning "$INSTDIR\dogear-hear.exe" "${PRODUCTNAME}"
  ; What was downloaded for talking is large, and of no use without Dogear. The notes beside it stay.
  ${If} $UpdateMode <> 1
    RMDir /r "$PROFILE\Dogear\.speech"
  ${EndIf}
  ClearErrors
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Uninstalling opens Dogear's own uninstall window (dogear-uninstall.exe, the setup
  ; without the installers in it, installed with the app by the Build workflow), which runs
  ; uninstall.exe silently. Tools that uninstall without a window keep uninstall.exe itself.
  ${If} ${FileExists} "$INSTDIR\dogear-uninstall.exe"
    WriteRegStr SHCTX "${UNINSTKEY}" "UninstallString" "$\"$INSTDIR\dogear-uninstall.exe$\""
    WriteRegStr SHCTX "${UNINSTKEY}" "QuietUninstallString" "$\"$INSTDIR\uninstall.exe$\" /S"
  ${EndIf}

  ; The Start menu shortcut, which Windows search finds Dogear by. The setup runs the
  ; installer with /NS, so that the desktop shortcut is its own choice, but /NS skips the
  ; Start menu shortcut too, and updates skip it always. So it's made here, as the installer
  ; makes it, whenever it's missing: updates add it for anyone installed without one. The
  ; uninstaller removes it.
  ${IfNot} ${FileExists} "$SMPROGRAMS\${PRODUCTNAME}.lnk"
    CreateShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    !insertmacro SetLnkAppUserModelId "$SMPROGRAMS\${PRODUCTNAME}.lnk"
  ${EndIf}

  ; Tell Windows that programs' icons may have changed (SHCNE_ASSOCCHANGED, SHCNF_FLUSH), so
  ; that a new icon shows without waiting for Windows to notice.
  System::Call "shell32::SHChangeNotify(i 0x08000000, i 0x1000, p 0, p 0)"
!macroend
