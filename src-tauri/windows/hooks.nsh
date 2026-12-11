; Installer hooks: remove the old Electron akuse when this version installs.
;
; The Electron builds (electron-builder, appId com.aleganza.akuse) registered
; their uninstaller under a fixed id derived from that appId, per machine
; (HKLM, /allusers) or per user (HKCU, /currentuser).

!define AKUSE_ELECTRON_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\b4b9824b-6920-5a44-8f09-bbbe25a5f993"

!macro NSIS_HOOK_PREINSTALL
  ; 1. keep login, history and settings: this version reads them from its own
  ;    folder first, so copy them over before the old uninstaller runs
  IfFileExists "$APPDATA\com.v4lss.akuse\config.json" akuse_copied
  IfFileExists "$APPDATA\akuse-beta\config.json" 0 akuse_copied
    CreateDirectory "$APPDATA\com.v4lss.akuse"
    CopyFiles /SILENT "$APPDATA\akuse-beta\config.json" "$APPDATA\com.v4lss.akuse\config.json"
  akuse_copied:

  ; 2. find the old uninstaller: machine-wide (64 and 32-bit view), then per user
  StrCpy $R0 ""
  SetRegView 64
  ReadRegStr $R0 HKLM "${AKUSE_ELECTRON_KEY}" "QuietUninstallString"
  StrCmp $R0 "" 0 akuse_found
  SetRegView 32
  ReadRegStr $R0 HKLM "${AKUSE_ELECTRON_KEY}" "QuietUninstallString"
  StrCmp $R0 "" 0 akuse_found
  SetRegView 64
  ReadRegStr $R0 HKCU "${AKUSE_ELECTRON_KEY}" "QuietUninstallString"
  StrCmp $R0 "" akuse_done akuse_found

  akuse_found:
  ; the value is: "C:\...\Uninstall akuse.exe" /allusers /S
  ; split the quoted program from its arguments
  StrCpy $R1 $R0 1
  StrCmp $R1 '"' 0 akuse_done
  StrCpy $R2 1
  akuse_scan:
    StrCpy $R1 $R0 1 $R2
    StrCmp $R1 "" akuse_done
    StrCmp $R1 '"' akuse_split
    IntOp $R2 $R2 + 1
    Goto akuse_scan
  akuse_split:
  IntOp $R3 $R2 - 1
  StrCpy $R4 $R0 $R3 1          ; program
  IntOp $R2 $R2 + 1
  StrCpy $R5 $R0 "" $R2         ; arguments
  IfFileExists "$R4" 0 akuse_done

  DetailPrint "Removing the previous akuse (Electron)..."
  ; --updated: the old uninstaller keeps %APPDATA%\akuse-beta (login, history).
  ; ExecShell, not Exec: a machine-wide install asks for admin rights (UAC)
  ExecShellWait "open" "$R4" "$R5 --updated" SW_HIDE

  ; the NSIS uninstaller relaunches itself from %TEMP% and returns at once:
  ; wait until it has removed its registry entry (at most 60 s)
  StrCpy $R6 0
  akuse_wait:
    ClearErrors
    ReadRegStr $R0 HKLM "${AKUSE_ELECTRON_KEY}" "QuietUninstallString"
    StrCmp $R0 "" 0 akuse_still_there
    ReadRegStr $R0 HKCU "${AKUSE_ELECTRON_KEY}" "QuietUninstallString"
    StrCmp $R0 "" akuse_done
    akuse_still_there:
    IntOp $R6 $R6 + 1
    IntCmp $R6 120 akuse_done
    Sleep 500
    Goto akuse_wait

  akuse_done:
  SetRegView 64
!macroend
