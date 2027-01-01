; The AI Hub installer. Built by build.ps1, which passes the version and the prepared folder.
#ifndef Version
  #error "Run build.ps1"
#endif

[Setup]
AppId={{7B0C2C1E-6C0B-4C1D-9E0F-AE5C1F2D4321}
AppName=AI Hub
AppVersion={#Version}
AppVerName=AI Hub {#Version}
AppPublisher=Minhajul Abadin, Raven Communication
AppPublisherURL=https://github.com/minhajtanvir1996/AIHub
AppSupportURL=https://github.com/minhajtanvir1996/AIHub/issues
AppUpdatesURL=https://github.com/minhajtanvir1996/AIHub/releases/latest
VersionInfoVersion={#Version}
VersionInfoProductName=AI Hub
VersionInfoDescription=AI Hub Setup
DefaultDirName={localappdata}\Programs\AI Hub
; for this user only, so no administrator is needed
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
DisableWelcomePage=yes
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
ShowLanguageDialog=yes
LanguageDetectionMethod=none
WizardStyle=modern
WizardImageFile=wizard-big.bmp
WizardSmallImageFile=wizard-small.bmp
SetupIconFile=aihub.ico
UninstallDisplayIcon={app}\AIHub.exe
UninstallDisplayName=AI Hub
CloseApplications=no
Compression=lzma2/max
SolidCompression=yes
OutputDir=out
OutputBaseFilename=AIHub-Setup

[Languages]
Name: "bn"; MessagesFile: "compiler:Default.isl,bangla.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
bn.Desktop=ডেস্কটপে AI Hub-এর আইকন রাখুন
en.Desktop=Put an AI Hub icon on the desktop
bn.Extra=আইকন:
en.Extra=Icons:
bn.OpenNow=এখনই AI Hub খুলুন
en.OpenNow=Open AI Hub now
bn.IsOpen=AI Hub এখন খোলা আছে। এগোলে চলতি কাজ থামবে আর AI Hub বন্ধ হবে। পরে বাকি কাজ আবার চালানো যাবে।%n%nএগোব?
en.IsOpen=AI Hub is open. If you go on, running work stops and AI Hub closes. You can go on with the work later.%n%nGo on?
bn.StillOpen=AI Hub বন্ধ হয়নি। ঘড়ির পাশের আইকন থেকে বন্ধ করে আবার চেষ্টা করুন।
en.StillOpen=AI Hub did not close. Close it from the icon near the clock and try again.
bn.AlsoData=আপনার গ্রুপ, চ্যাট, সেটিং, ফাইলের ব্যাকআপ আর ভেতরের ব্রাউজারের লগইনও মুছব?%n%nহ্যাঁ চাপলে এগুলো আর ফেরত আসবে না। না চাপলে থেকে যাবে, পরে আবার ইনস্টল করলে সব আগের মতো পাবেন।%n%nআপনার কাজের ফোল্ডারগুলোয় হাত পড়বে না।
en.AlsoData=Also delete your groups, chats, settings, file backups and the sign-ins of the built-in browser?%n%nYes deletes them for good. No keeps them, and they are back when you install AI Hub again.%n%nYour work folders are not touched.

[Tasks]
Name: "desktopicon"; Description: "{cm:Desktop}"; GroupDescription: "{cm:Extra}"

[InstallDelete]
; files of an older version must not stay behind
Type: filesandordirs; Name: "{app}\app"
Type: filesandordirs; Name: "{app}\runtime"

[Files]
Source: "{#Stage}\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{userprograms}\AI Hub"; Filename: "{app}\AIHub.exe"; AppUserModelID: "RavenCommunication.AIHub"
Name: "{userdesktop}\AI Hub"; Filename: "{app}\AIHub.exe"; AppUserModelID: "RavenCommunication.AIHub"; Tasks: desktopicon

[Run]
Filename: "{app}\AIHub.exe"; Description: "{cm:OpenNow}"; Flags: postinstall nowait skipifsilent

[Code]
var
  AlsoData: Boolean;

function IsOpen: Boolean;
begin
  Result := CheckForMutexes('Local\AIHub.Running');
end;

function CloseIt(Exe: String): Boolean;
var
  Code: Integer;
begin
  Result := Exec(Exe, '--quit', '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0);
  if Result then Sleep(500);
end;

procedure CurPageChanged(Page: Integer);
begin
  if Page = wpSelectTasks then WizardForm.NextButton.Caption := SetupMessage(msgButtonInstall);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  if IsOpen then begin
    if (not WizardSilent) and (MsgBox(CustomMessage('IsOpen'), mbConfirmation, MB_YESNO) <> IDYES) then
      Result := CustomMessage('StillOpen')
    else if not CloseIt(ExpandConstant('{app}\AIHub.exe')) then
      Result := CustomMessage('StillOpen');
  end;
end;

function InitializeUninstall: Boolean;
begin
  Result := True;
  AlsoData := False;
  if IsOpen then begin
    if (not UninstallSilent) and (MsgBox(CustomMessage('IsOpen'), mbConfirmation, MB_YESNO) <> IDYES) then begin
      Result := False;
      Exit;
    end;
    if not CloseIt(ExpandConstant('{app}\AIHub.exe')) then begin
      if not UninstallSilent then MsgBox(CustomMessage('StillOpen'), mbError, MB_OK);
      Result := False;
      Exit;
    end;
  end;
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
begin
  { the second button, No, is the one that Enter presses }
  if Step = usUninstall then
    if (not UninstallSilent) and DirExists(ExpandConstant('{localappdata}\AIHub')) then
      AlsoData := MsgBox(CustomMessage('AlsoData'), mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES;
  if (Step = usPostUninstall) and AlsoData then
    DelTree(ExpandConstant('{localappdata}\AIHub'), True, True, True);
end;
