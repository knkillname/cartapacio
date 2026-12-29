# RPM specification for Cartapacio built from the staged release tree.
# The build script passes cartapacio_stage, cartapacio_version, and target arch.

%global cartapacio_libdir /usr/lib64
%global debug_package %{nil}

Name:           cartapacio
Version:        %{cartapacio_version}
Release:        1
Summary:        Personal desktop wiki for local Markdown pages
License:        MIT
URL:            https://github.com/knkillname/cartapacio
Source0:        cartapacio.spec
AutoReqProv:    yes
Requires:       nodejs

%description
Cartapacio is a calm, personal desktop wiki that treats an ordinary folder
as a notebook of portable Markdown pages with a GNOME desktop interface,
optional tasks, journal entries, links, and page resource bundles.

%prep

%build

%install
rm -rf %{buildroot}
install -d -m 0755 %{buildroot}%{_bindir}
install -d -m 0755 %{buildroot}%{cartapacio_libdir}
install -d -m 0755 %{buildroot}%{_datadir}/applications
install -d -m 0755 %{buildroot}%{_datadir}/icons/hicolor/scalable/apps
install -d -m 0755 %{buildroot}%{_datadir}/locale
install -d -m 0755 %{buildroot}%{_datadir}/doc/cartapacio

install -m 0755 %{cartapacio_stage}/cartapacio %{buildroot}%{_bindir}/cartapacio
install -m 0755 %{cartapacio_stage}/cartapacio-mcp %{buildroot}%{_bindir}/cartapacio-mcp
cp -a %{cartapacio_stage}/lib/cartapacio %{buildroot}%{cartapacio_libdir}/cartapacio
install -m 0644 %{cartapacio_stage}/io.github.cartapacio.Cartapacio.desktop \
  %{buildroot}%{_datadir}/applications/io.github.cartapacio.Cartapacio.desktop
install -m 0644 %{cartapacio_stage}/io.github.cartapacio.Cartapacio.svg \
  %{buildroot}%{_datadir}/icons/hicolor/scalable/apps/io.github.cartapacio.Cartapacio.svg
cp -a %{cartapacio_stage}/share/locale/. %{buildroot}%{_datadir}/locale/
install -m 0644 %{cartapacio_stage}/LICENSE %{buildroot}%{_datadir}/doc/cartapacio/LICENSE

%post
if [ -f %{cartapacio_libdir}/cartapacio/chrome-sandbox ]; then
  chmod 4755 %{cartapacio_libdir}/cartapacio/chrome-sandbox || :
fi
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q %{_datadir}/applications || :
fi

%files
%license %{_datadir}/doc/cartapacio/LICENSE
%{_bindir}/cartapacio
%{_bindir}/cartapacio-mcp
%dir %{cartapacio_libdir}/cartapacio
%{cartapacio_libdir}/cartapacio/*
%{_datadir}/applications/io.github.cartapacio.Cartapacio.desktop
%{_datadir}/icons/hicolor/scalable/apps/io.github.cartapacio.Cartapacio.svg
%{_datadir}/locale/*/LC_MESSAGES/cartapacio.mo
%{_datadir}/locale/cartapacio.*.json

%changelog
* Mon Dec 28 2026 Cartapacio Contributors <cartapacio@users.noreply.github.com> - %{version}-1
- Release %{version}.
