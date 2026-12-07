#ifndef AppVersion
#define AppVersion "1.0.0"
#endif

[Setup]
AppName=Supplier Price Submission
AppVersion={#AppVersion}
AppPublisher=Randicor Epic Sdn Bhd
DefaultDirName={autopf}\SupplierPrice
DefaultGroupName=Supplier Price Submission
OutputDir=build
OutputBaseFilename=SupplierPriceSetup
Compression=lzma2
SolidCompression=yes
PrivilegesRequired=admin
ArchitecturesInstallIn64BitMode=x64compatible
DisableProgramGroupPage=yes

[Dirs]
Name: "{commonappdata}\SupplierPrice"; Permissions: users-modify
Name: "{commonappdata}\SupplierPrice\logs"; Permissions: users-modify

[Files]
Source: "build\app\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion
Source: "start-app.cmd"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\Start Supplier Price"; Filename: "{app}\start-app.cmd"; WorkingDir: "{app}"
Name: "{group}\Open in browser"; Filename: "http://localhost:{code:GetPort}"
Name: "{group}\Uninstall"; Filename: "{uninstallexe}"

[Run]
Filename: "{app}\start-app.cmd"; Description: "Start the app now"; Flags: postinstall nowait skipifsilent

[Code]
var
  AdminPage: TInputQueryWizardPage;

function GetPort(Param: String): String;
begin
  Result := '3000';
end;

procedure InitializeWizard;
begin
  AdminPage := CreateInputQueryPage(wpSelectDir, 'First administrator', 'Create the first administrator account',
    'This account is used once to create the other accounts. The password needs at least 12 characters. The AI key is optional; leave it empty to use the app without AI.');
  AdminPage.Add('Administrator username:', False);
  AdminPage.Add('Administrator password:', True);
  AdminPage.Add('Repeat the password:', True);
  AdminPage.Add('AI key (optional):', True);
  AdminPage.Values[0] := 'admin';
end;

function NextButtonClick(CurPageID: Integer): Boolean;
begin
  Result := True;
  if CurPageID = AdminPage.ID then
  begin
    if Length(Trim(AdminPage.Values[0])) < 3 then
    begin
      MsgBox('Enter a username of at least 3 characters.', mbError, MB_OK);
      Result := False;
    end
    else if Length(AdminPage.Values[1]) < 12 then
    begin
      MsgBox('The password needs at least 12 characters.', mbError, MB_OK);
      Result := False;
    end
    else if AdminPage.Values[1] <> AdminPage.Values[2] then
    begin
      MsgBox('The two passwords are not the same.', mbError, MB_OK);
      Result := False;
    end;
  end;
end;

procedure WriteSettings(Hash: String);
var
  Lines: TArrayOfString;
  DataDir: String;
begin
  DataDir := ExpandConstant('{commonappdata}\SupplierPrice');
  SetArrayLength(Lines, 12);
  Lines[0] := 'PORT=3000';
  Lines[1] := 'HOST=127.0.0.1';
  Lines[2] := 'NODE_ENV=production';
  Lines[3] := 'DATA_DIR=' + DataDir;
  Lines[4] := 'PROMPTS_DIR=' + ExpandConstant('{app}\prompts');
  Lines[5] := 'APP_TIMEZONE=Asia/Kuala_Lumpur';
  Lines[6] := 'BOOTSTRAP_ADMIN_USERNAME=' + Trim(AdminPage.Values[0]);
  Lines[7] := 'BOOTSTRAP_ADMIN_PASSWORD_HASH=' + Hash;
  Lines[8] := 'LLM_API_KEY=' + Trim(AdminPage.Values[3]);
  Lines[9] := 'LEGACY_EXPORT_DIR=' + DataDir + '\import\exports';
  Lines[10] := 'LEGACY_COMPANY_DIR=' + DataDir + '\import\company_files';
  Lines[11] := 'AUTO_IMPORT=true';
  SaveStringsToFile(ExpandConstant('{commonappdata}\SupplierPrice\settings.env'), Lines, False);
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  Tmp, OutFile, Cmd: String;
  Code: Integer;
  Hash: AnsiString;
begin
  if CurStep = ssPostInstall then
  begin
    if FileExists(ExpandConstant('{commonappdata}\SupplierPrice\settings.env')) then Exit;
    Tmp := ExpandConstant('{tmp}\pw.txt');
    OutFile := ExpandConstant('{tmp}\hash.txt');
    SaveStringToFile(Tmp, AdminPage.Values[1], False);
    Cmd := '/C ""' + ExpandConstant('{app}\node.exe') + '" "' + ExpandConstant('{app}\scripts\hash-password.mjs') + '" "' + Tmp + '" > "' + OutFile + '""';
    if not Exec(ExpandConstant('{cmd}'), Cmd, ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, Code) or (Code <> 0) then
    begin
      MsgBox('Could not prepare the administrator password. Nothing was saved.', mbError, MB_OK);
      Exit;
    end;
    if LoadStringFromFile(OutFile, Hash) then WriteSettings(Trim(String(Hash)));
    DeleteFile(Tmp);
    DeleteFile(OutFile);
  end;
end;
