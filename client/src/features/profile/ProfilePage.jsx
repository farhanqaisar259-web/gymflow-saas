import { useState } from "react";
import { apiRequest } from "../../api/client.js";
import { useAuth } from "../../auth/AuthContext.js";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import { FormField, Input } from "../../components/ui/FormField.jsx";
import { useToast } from "../../components/ui/ToastContext.js";
import PageHeader from "../../components/ui/PageHeader.jsx";

function ProfilePage() {
  const { user, activeOrganization, updateProfile } = useAuth();
  const { notify } = useToast();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [profileError, setProfileError] = useState("");
  const [profileFields, setProfileFields] = useState({});
  const [savingProfile, setSavingProfile] = useState(false);
  const [passwords, setPasswords] = useState({ currentPassword: "", newPassword: "" });
  const [passwordError, setPasswordError] = useState("");
  const [passwordFields, setPasswordFields] = useState({});
  const [savingPassword, setSavingPassword] = useState(false);

  const saveProfile = async (event) => {
    event.preventDefault();
    setSavingProfile(true);
    setProfileError("");
    setProfileFields({});
    try {
      await updateProfile(displayName);
      notify("Profile updated.");
    } catch (error) {
      setProfileError(error.message);
      setProfileFields(error.fields || {});
    } finally {
      setSavingProfile(false);
    }
  };

  const changePassword = async (event) => {
    event.preventDefault();
    setSavingPassword(true);
    setPasswordError("");
    setPasswordFields({});
    try {
      await apiRequest("/auth/change-password", { method: "POST", body: passwords });
      setPasswords({ currentPassword: "", newPassword: "" });
      notify("Password changed. Other sessions were signed out.");
    } catch (error) {
      setPasswordError(error.message);
      setPasswordFields(error.fields || {});
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <>
      <PageHeader eyebrow="Account" title="My profile" description="Manage your identity and password." />
      <div className="settings-grid">
        <section className="panel form-panel">
          <h2>Profile information</h2>
          <p className="section-copy">Your email is your sign-in identity and cannot be changed here.</p>
          {profileError && <Alert>{profileError}</Alert>}
          <form onSubmit={saveProfile} noValidate>
            <FormField label="Display name" error={profileFields.displayName?.[0]}>
              <Input value={displayName} maxLength="150" onChange={(event) => setDisplayName(event.target.value)} />
            </FormField>
            <FormField label="Email address"><Input value={user.email} disabled /></FormField>
            <FormField label="Active organization"><Input value={activeOrganization?.name || "No active organization"} disabled /></FormField>
            <Button type="submit" disabled={savingProfile}>{savingProfile ? "Saving…" : "Save profile"}</Button>
          </form>
        </section>
        <section className="panel form-panel">
          <h2>Change password</h2>
          <p className="section-copy">Use at least 12 characters. Other active sessions will be revoked.</p>
          {passwordError && <Alert>{passwordError}</Alert>}
          <form onSubmit={changePassword} noValidate>
            <FormField label="Current password" error={passwordFields.currentPassword?.[0]}>
              <Input type="password" autoComplete="current-password" value={passwords.currentPassword} onChange={(event) => setPasswords({ ...passwords, currentPassword: event.target.value })} />
            </FormField>
            <FormField label="New password" error={passwordFields.newPassword?.[0]}>
              <Input type="password" autoComplete="new-password" value={passwords.newPassword} onChange={(event) => setPasswords({ ...passwords, newPassword: event.target.value })} />
            </FormField>
            <Button type="submit" disabled={savingPassword}>{savingPassword ? "Changing…" : "Change password"}</Button>
          </form>
        </section>
      </div>
    </>
  );
}

export default ProfilePage;
