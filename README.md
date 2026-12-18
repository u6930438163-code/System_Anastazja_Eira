# Anastazja_Os

[Instrukcja dla AI Studio i mapa projektu](docs/Anastazja_Os_AI_Studio.md)

Anastazja_Os zawiera panel operatora, czat, mostek WebSocket pod `/ws/live-transmission`, moduły wirtualnego systemu i lokalny serwer MCP po stdio. Procesy, pliki VM i telemetria mostka są modelowane w aplikacji. Ich status nie potwierdza połączenia z zewnętrzną maszyną. Potwierdzenie stanu sieci dostarcza oddzielny monitor hosta z Linuksem.

## Uruchomienie lokalne

Użyj Node.js 24 i Bun 1.4.5. Zmienne z `.env.example` ustaw w środowisku procesu lub magazynie sekretów hosta. Plik jest wzorem. Nie wstawiaj kluczy do kodu, zmiennych `VITE_*` ani argumentów wiersza poleceń.

```bash
bun install --frozen-lockfile --ignore-scripts
npm run dev
```

Otwórz `http://127.0.0.1:3000`. Domyślnie serwer nasłuchuje na IPv4 loopback. Na zaufanej, jednoosobowej stacji ustaw hasło operatora podczas pierwszego bezpośredniego wejścia. Na współdzielonym komputerze ustaw losowy `SHADOW_ADMIN_TOKEN` przed pierwszym startem. Token ma pierwszeństwo przed zapisanym hasłem. Użyj co najmniej 32 losowych znaków ASCII bez spacji. Uszkodzony rekord hasła blokuje ponowną inicjalizację przez przeglądarkę.

Do uruchomienia wersji produkcyjnej zbuduj interfejs jako użytkownik aplikacji.

```bash
npm run build
NODE_ENV=production npm start
```

## Czat i załączniki

Kliknij spinacz przy polu wiadomości, zaznacz wiele plików albo przeciągnij je nad pole. Możesz również wkleić obraz ze schowka. Usuń zbędne pozycje krzyżykiem, wpisz pytanie i kliknij **Wyślij**. Bez pytania silnik pokaże początkowe fragmenty. Pobierz oryginał, klikając nazwę w historii.

Obsługiwane formaty to DOCX, PDF, JPG/JPEG, PNG, WebP, TXT, MD, CSV i JSON. Formularz dopuszcza do 10 plików, do 25 MiB na plik i łącznie 50 MiB. Brama powinna przyjąć także do 128 KiB narzutu formularza. Serwer przyjmuje najwyżej dwie wysyłki naraz, kończy odbiór po 120 s lub 45 s bezczynności. OCR zależy od narzędzi hosta.

**Zachowaj własne kopie oryginałów.** Serwer usuwa powiązane pliki wraz z wiadomościami, również po przekroczeniu retencji. Wyczyszczenie rozmowy usuwa jej podglądy w historii agenta i dzienniku konta. Zachowuje osobno zapisane notatki oraz istniejące kopie zapasowe. Odtworzenie starej kopii może przywrócić wyczyszczone wiadomości.

## Dostęp sieciowy

| Tryb | Warunki | Dostęp |
| --- | --- | --- |
| Lokalny | Bez ustawień zdalnych | Tylko bezpośrednio przez loopback. Bez potwierdzenia hosta działa czat lokalny. |
| Double VPN | Izolacja Linux, `SHADOW_VPN_EXIT_IP`, `SHADOW_ADMIN_TOKEN` i zbudowany `dist` | Jeden dedykowany adres klienta widziany przez serwer w tunelu. Bez pośrednika. |
| Podgląd HTTPS | `SHADOW_PREVIEW_ORIGIN`, `SHADOW_PREVIEW_PROXY_IP`, `SHADOW_ADMIN_TOKEN` i zbudowany `dist` | Tylko wskazany serwer proxy oraz dokładny adres aplikacji. |
| Automatyczny podgląd AI Studio | Rozpoznana domena środowiska, lokalne proxy HTTPS i `SHADOW_ADMIN_TOKEN` | Bez prawidłowego sekretu panel podaje instrukcję konfiguracji, a API odmawia sesji. |

Każdy dostęp zdalny wymaga losowego tokenu o długości od 32 do 256 znaków ASCII bez spacji. Ustaw go w sekretach serwera przed udostępnieniem podglądu. Konfiguracja pierwszego hasła jest możliwa tylko bezpośrednio na lokalnym hoście. Tryb Double VPN wyklucza podgląd przez proxy.

### Podgląd za proxy

Ustaw `SHADOW_PREVIEW_ORIGIN` na pełny origin HTTPS podglądu bez końcowego ukośnika, ścieżki i symboli wieloznacznych. W `SHADOW_PREVIEW_PROXY_IP` wpisz stały adres bezpośredniego, zaufanego proxy. Proxy ma usuwać dostarczone przez klienta nagłówki przekazywania i ustawiać pojedyncze `X-Forwarded-Proto: https`. Powinno zachować publiczny Host lub podać dokładny publiczny `X-Forwarded-Host` przy lokalnym Host. Ogranicz dostęp do portu backendu na zaporze i ustaw uwierzytelnianie na bramie. Nie ufaj współdzielonemu adresowi, za którym inne usługi mogą kontrolować nagłówki.

W podglądzie ramki są ograniczone do własnej domeny, `https://aistudio.google.com` i `https://makersuite.google.com`. Podgląd nie daje potwierdzenia Double VPN. Czcionki panelu są dostarczane z aplikacją. Ich licencje znajdują się w `dist/font-licenses.txt`.

### Dwa tunele WireGuard

Launcher wymaga własnego hosta Linux, iproute2, wireguard-tools, nftables i util-linux. Użyj osobnego konta aplikacji bez uprawnień administratora. Przygotuj dwa pliki formatu `wg setconf` z jednym peerem każdy, różnymi numerycznymi adresami IPv4 i uprawnieniami root 0400 lub 0600. Pierwszy peer musi mieć w AllowedIPs adres drugiego, a drugi trasę `0.0.0.0/0`. Ustaw dedykowany adres IPv4 klienta w `SHADOW_VPN_EXIT_IP`. Przed uruchomieniem zweryfikuj konfigurację po obu stronach tunelu i przygotuj `dist`.

```bash
sudo --preserve-env=SHADOW_VPN_EXIT_IP,SHADOW_ADMIN_TOKEN \
  bash scripts/run-double-vpn.sh APP_USER /bezpieczna/sciezka/hop1.conf /bezpieczna/sciezka/hop2.conf HOP1_CIDR HOP2_CIDR DNS_IP
```

Launcher tworzy oddzielną przestrzeń sieciową. Monitor sprawdza aktualność handshake obu tuneli oraz odnowienie reguły nftables. Potwierdzenie hosta wygasa po 12 sekundach. Proces aplikacji działa bez uprawnień root i dodatkowych grup. Łącz się przez adres interfejsu serwera w tunelu i właściwy port. Serwer Node obsługuje HTTP wewnątrz tunelu. Cała droga klienta do serwera musi być szyfrowana. Nie wystawiaj portu w sieci publicznej.

Stan na dysku, komendy czatu i przycisk przywracania nie zastępują potwierdzenia hosta. Po utracie potwierdzenia aplikacja odrzuca nowe połączenia VPN i zamyka śledzone gniazda. Air-Gap zatrzymuje ruch wychodzący aplikacji. Zarządzanie przez dopuszczony kanał wejściowy pozostaje dostępne. Zanim udostępnisz usługę, sprawdź na docelowym hoście blokadę po utracie każdego z tuneli i po zatrzymaniu monitora. Sam proces Node nie zastępuje zapory systemowej.

## Dane i sesje

- Ustaw trwały prywatny `SHADOW_RUNTIME_STATE_DIR` poza repozytorium i katalogami publicznymi. Domyślna lokalizacja to `~/.local/state/shadow-si-runtime-mirror`. Aplikacja używa AES-256-GCM z osobnym losowym wektorem dla każdego zapisu stanu, manifestu połączenia i załącznika. Nazwa pliku jest uwierzytelniana. Skrót hasła, pliki konfiguracyjne i raport hosta pozostają odrębnymi plikami prywatnymi. Używaj szyfrowania dysku.
- **Przed aktualizacją zatrzymaj procesy i wykonaj kopię według instrukcji poniżej.** Pierwszy start serwera lub CLI przekształca dotychczasowe pliki. Klucz powstaje poza katalogiem stanu w `SHADOW_KEY_DIRECTORY`, domyślnie `~/.local/state/anastazja-keys`. Przechowuj go osobno na trwałym nośniku. Zachowaj też plik `.vault-id`. Zastosuj te same ustawienia dla usługi, CLI, MCP i kopii. Utrata klucza wymaga odtworzenia danych z archiwum. Po migracji nie uruchamiaj starszego serwera na tych danych. Pliki mają prawa 0600, katalogi 0700.
- Sesja trwa do czterech godzin i wygasa po 30 minutach bezczynności. Przycisk **Wyloguj** w nagłówku odwołuje sesję, usuwa ciasteczko i zamyka WebSocket. Limit wynosi 12 prób logowania lub konfiguracji hasła na pięć minut.
- API wymaga tokena sesji w `X-Shadow-Session`. Klient używa `X-Shadow-Restore: 1` przy odtwarzaniu sesji z ciasteczka HttpOnly. WebSocket wymaga właściwego Origin i podprotokołów `shadow-session` oraz `shadow-token.<token>`. Wyłącz rejestrowanie ciał logowania, Cookie, Authorization, X-Shadow-Session i Sec-WebSocket-Protocol.
- Lokalny MCP działa przez `node scripts/mcp-stdio.mjs`. Udostępniaj stdio wyłącznie zaufanemu klientowi uruchomionemu na koncie operatora. Narzędzia wykonawcze mogą zmieniać stan aplikacji.
- Domyślnie czat jest lokalny. Jeżeli ustawisz `GEMINI_API_KEY` i uruchomisz usługę z potwierdzonym przez host Double VPN, zewnętrzny model może otrzymać bieżące pytanie, podstawowe liczniki Solar i do 16 wcześniejszych nieprzypiętych wiadomości z udanych rozmów z tym modelem na tym kanale. Przy obsłudze dokumentów aplikacja pozostaje lokalna. Załączniki, fragmenty z odczytu, historia lokalna, pliki projektu i dzienniki są wykluczone z kontekstu. Treść wpisana ręcznie w nowym pytaniu jest częścią tego pytania. W trybie poufnym zostaw klucz nieustawiony.
- W tym wydaniu serwer nie wymaga tokena GitHub ani klucza skarbca. Nie udostępniaj ich procesowi aplikacji. Po podejrzeniu ujawnienia sekretu wymień go u dostawcy i uruchom usługę ponownie.

## Kontrola zmian

```bash
npm run check
node scripts/scan-repository-secrets.mjs
node scripts/audit-dependencies.mjs
bash -n scripts/run-double-vpn.sh
```

Audyt po instalacji porównuje `bun.lock` oraz zainstalowane pakiety zagnieżdżone z OSV i npm. CI rozdziela testy, skan podatności i generowanie CycloneDX na zadania `verify`, `security` i `sbom`. Pobiera konkretny commit z publicznego repozytorium i sprawdza SHA-512 obu narzędzi przed uruchomieniem. Przy zmianie widoczności na prywatną skonfiguruj dostęp tylko do odczytu. Do kontroli przed scaleniem użyj tych trzech nazw zadań w ochronie gałęzi `main`.

Nowy stan Solar zawiera 24 jednostki. Dodawanie i odczyt zachowują większe floty, bez limitu łącznej liczby jednostek. Operację powyżej 1024 nowych jednostek podziel na części. Nadal obowiązuje budżet rozmiaru całego zapisu. Dane istniejącej floty pozostają bez zmian.

## Zasady bezpieczeństwa i migracja

- Automatyczny podgląd rozpoznaje zgodne metadane środowiska AI Studio i dokładną domenę usługi. Do zalogowania nadal potrzebny jest sekret operatora.
- Tryb deweloperski wymaga logowania. Na współdzielonym komputerze ustaw token przed pierwszym startem.
- MCP domyślnie działa tylko do odczytu. Wyłącznie dla zaufanego klienta ustaw SHADOW_MCP_ALLOW_EXECUTE=1 w środowisku procesu MCP. Obejmuje to również starsze aliasy. Odizoluj proces od sekretów i nie udostępniaj stdio przez sieć.
- Tryb bez VPN w symulacji nie uprawnia do rzeczywistych połączeń. DISABLE_VPN i SHADOW_DISABLE_VPN nie wyłączają kontroli. Wywołania zewnętrzne wymagają potwierdzenia hosta. Kontrola w Node nie zastępuje reguł zapory.
- Serwer emituje na stderr zdarzenia http_rejected dla 401, 403, 429 i 5xx. Po 60 zdarzeniach na minutę wysyła audit_throttled i pomija dalsze wpisy w tym oknie. Skieruj dziennik do chronionego odbiornika i ustaw alarm na audit_throttled oraz powtarzające się 401. Po podejrzeniu przejęcia zatrzymaj usługę, wymień token i klucze dostawców, sprawdź stan i uruchom ponownie. Restart usuwa sesje z pamięci.
- Generuj spis zależności wszystkich platform poleceniem `node scripts/sbom.mjs > anastazja.cdx.json` w prywatnym katalogu roboczym z własną ścieżką wyjściową. CI wypisuje sumy SHA-256. Do potwierdzenia pochodzenia wydania potrzebny jest również podpis zaufanego systemu publikacji.

### Kopia i odtwarzanie

Zatrzymaj wszystkie procesy zapisujące stan. W prywatnym katalogu poza repozytorium i poza katalogiem stanu przygotuj jednorazowo klucz. Przechowuj go osobno w magazynie sekretów. Poniższe polecenia wymagają Node 24 i ustawienia SHADOW_RUNTIME_STATE_DIR na pełną ścieżkę. Uruchom jako właściciel danych. Użyj nowych nazw dla każdej kopii i próby odzyskania.

```bash
umask 077
private=$(mktemp -d "$HOME/anastazja-recovery.XXXXXXXX")
openssl rand -hex 32 > "$private/recovery.key"
node scripts/state-backup.mjs backup "${SHADOW_RUNTIME_STATE_DIR:?}" "$private/state.enc" "$private/recovery.key"
node scripts/state-backup.mjs restore "$private/state.enc" "$private/test-restore" "$private/recovery.key"
node scripts/state-backup.mjs backup "$private/test-restore" "$private/verified.aosbak" "$private/recovery.key"
```

Archiwum v2 chroni stan, rekord hasła i wszystkie załączniki powiązane z historią. Weryfikacja obejmuje każdą część. Brak pliku lub zmiana bajtów przerywa operację. Przywracanie do nowego katalogu tworzy nowy klucz lokalny. Odtwarzanie starszych archiwów v1 działa dla stanów bez odwołań do załączników. Jeżeli v1 pomija wymagane pliki, użyj wcześniejszej wersji narzędzia w katalogu tymczasowym, dołącz oryginalny katalog `chat-files` i wykonaj kopię v2. Chroń klucz odzyskiwania osobno. Sekrety środowiska i konfiguracje VPN wymagają osobnej kopii.

### Opcjonalna usługa lokalna Linux

Szablon deploy/anastazja.service wymaga systemd, osobnego użytkownika i grupy anastazja, Node 24 w systemowym PATH oraz gotowego projektu z dist i node_modules w /opt/anastazja bez praw zapisu dla usługi. Przygotuj /etc/anastazja/operator.env jako root z prawami 0600 i pojedynczym wpisem SHADOW_ADMIN_TOKEN zawierającym 64 losowe cyfry szesnastkowe. Katalog stanu to /var/lib/anastazja. Przenieś dane świadomie przed pierwszym startem. Zweryfikuj szablon przez systemd-analyze verify i sprawdź obsługę filtrowania IP przez cgroup BPF. Profil ogranicza IP do localhost i nie służy do uruchamiania tuneli. Nie łącz go z launcherem Double VPN.

### Polecenia hosta

W terminalu OS wpisz `/host help`, `/host status` lub `/host report`. Wyniki dotyczą środowiska procesu serwera, które może być kontenerem. Raport zawiera czas, platformę, czas działania systemu oraz wolną pamięć i miejsce na dysku. Zapis zastępuje poprzedni plik data/host-report.json w katalogu stanu. Wymagana jest sesja z logowaniem hasłem lub tokenem i wyłączony tryb izolacji. Komendy hosta nie są wykonywane z odpowiedzi modelu.

### Integralność zapisu

Serwer i CLI inicjalizują nowy stan tylko przy braku pliku. Uszkodzony JSON, brak sekcji bridge lub doubleVpn oraz plik większy niż 2 MiB zatrzymują wczytywanie. Dotyczy to również starszych plików CLI, które mogły mieć do 4 MiB. Zachowaj oryginał, zatrzymaj procesy zapisujące i odtwórz sprawdzoną kopię w nowym katalogu. Przy przekroczeniu limitu zmniejsz dane na kopii roboczej przed ponownym uruchomieniem.

Aplikacja zapisuje stan atomowo przed potwierdzeniem zmiany. Błąd zapisu przywraca ostatni zatwierdzony stan w pamięci. Sprawdź dziennik, uprawnienia, miejsce na dysku i wielkość danych. Do odtwarzania użyj prywatnego katalogu nadrzędnego. Po przerwaniu operacji sprawdź, czy nie pozostały tymczasowe katalogi kopii lub odzyskiwania.
