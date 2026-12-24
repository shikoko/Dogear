use crate::launch::{Installed, Launch, installer_args, parse, target, update_args};

fn args(line: &str) -> Vec<String> {
    line.split(' ').map(String::from).collect()
}

#[test]
fn reads_what_the_updater_starts_it_with() {
    // Tauri's updater: passive, update, restart, the app's own arguments, then ours.
    let launch = parse(args("/P /UPDATE /R /ARGS /INSTALLED=C:\\Apps\\Dogear"));
    assert!(launch.update && launch.restart && !launch.silent && !launch.everyone);
    assert_eq!(launch.installed.as_deref(), Some("C:\\Apps\\Dogear"));
    assert_eq!(launch.pass_on, args("/UPDATE /R /ARGS"));
    assert_eq!(installer_args(&launch.pass_on), args("/S /UPDATE /R /ARGS"));
}

#[test]
fn updates_dogear_in_its_own_folder() {
    let install = Installed { folder: "D:\\My Tools\\Dogear".into(), version: None, everyone: false };
    let launch = parse(args("/P /UPDATE /R /INSTALLED=D:\\My"));
    // The folder it's in goes to the installer, last, whatever the registry says.
    assert_eq!(
        update_args(&launch.pass_on, Some(&install)),
        ["/S", "/UPDATE", "/R", "/D=D:\\My Tools\\Dogear"].map(String::from)
    );
    // A folder that came for it wins, and with nothing installed, nothing's added.
    assert_eq!(update_args(&args("/UPDATE /D=E:\\Dogear"), Some(&install)), args("/S /UPDATE /D=E:\\Dogear"));
    assert_eq!(update_args(&args("/UPDATE"), None), args("/S /UPDATE"));
}

#[test]
fn reads_an_update_at_quitting() {
    let launch = parse(args("/P /UPDATE"));
    assert!(launch.update && !launch.restart);
    assert_eq!(installer_args(&launch.pass_on), args("/S /UPDATE"));
}

#[test]
fn reads_a_silent_install_for_everyone() {
    let launch = parse(args("/S /D=D:\\Tools\\Dogear /ALLUSERS /NS"));
    assert!(launch.silent && launch.everyone && !launch.update);
    // The folder goes last, as NSIS wants it.
    assert_eq!(installer_args(&launch.pass_on), args("/S /NS /D=D:\\Tools\\Dogear"));
}

#[test]
fn reads_the_uninstall_window_s_folder() {
    let launch = parse(args("/UNINSTALL=C:\\Users\\maya\\AppData\\Local\\Dogear"));
    assert_eq!(launch.uninstall.as_deref(), Some("C:\\Users\\maya\\AppData\\Local\\Dogear"));
    assert!(launch.pass_on.is_empty() && !launch.update && !launch.silent);
}

#[test]
fn updates_the_dogear_that_asked() {
    let installs = [
        Installed { folder: "C:\\Users\\maya\\AppData\\Local\\Dogear".into(), version: None, everyone: false },
        Installed { folder: "C:\\Program Files\\Dogear".into(), version: None, everyone: true },
    ];
    let everyone = |folder: Option<&str>| target(&installs, folder).is_some_and(|install| install.everyone);
    assert!(everyone(Some("c:\\program files\\dogear\\")));
    assert!(!everyone(Some("C:\\Users\\maya\\AppData\\Local\\Dogear")));
    // Unknown, or not said (an older Dogear): the one just for you first.
    assert!(!everyone(Some("D:\\Elsewhere")));
    assert!(!everyone(None));
    assert!(target(&installs[1..], None).is_some_and(|install| install.everyone));
    assert_eq!(Launch::default().installed, None);
}
