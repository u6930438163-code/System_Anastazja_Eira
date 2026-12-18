# Anastazja_Os w AI Studio

## Architektura i marka

Anastazja_Os to aplikacja React z serwerem Node.js. AI Studio może służyć do edycji źródeł i podglądu. Czat działa w lokalnym silniku programowym A100. Nazwa silnika nie oznacza dostępności GPU. Panel VM przedstawia stan modelowany w aplikacji. Polecenia /host opisane w README dotyczą procesu na rzeczywistym hoście.

Serwer obsługuje czat, polecenia OS i subagenta bez przekazywania klucza Gemini. W źródłach pozostają starszy adapter i SDK używane przez kod zgodności oraz testy. Do obsługi plików nie konfiguruj zewnętrznego modelu.

## 1. Przygotowanie projektu

1. Rozpakuj paczkę do osobnego katalogu. Jeśli używana wersja AI Studio umożliwia import źródeł, wskaż katalog zawierający package.json, bun.lock, metadata.json, index.html i server.ts. Zachowaj strukturę src, scripts, docs, deploy i .github.
2. Wybierz środowisko pełnostosowe z Node.js 24 i Bun 1.4.5. Statyczny podgląd dist nie zapewnia API, sesji ani WebSocket.
3. Uruchom w katalogu głównym poniższe polecenia.

```bash
node --version
bun --version
bun install --frozen-lockfile --ignore-scripts
npm run check
```

Skrypt check wykonuje kontrolę TypeScript, testy i kompilację Vite. Wynik trafia do dist. Start produkcyjny wymaga tego katalogu i zależności wykonawczych, w tym tsx. Po zmianach interfejsu uruchom ponownie npm run build.

## 2. Uruchomienie

Na prywatnym komputerze uruchom `npm run dev` i otwórz http://127.0.0.1:3000. Przy pierwszym bezpośrednim wejściu ustaw hasło. Na komputerze współdzielonym skonfiguruj token przed startem. Sesja wygasa po 30 minutach bezczynności lub najpóźniej po 4 godzinach. Kończ pracę przyciskiem **Wyloguj**.

### Zdalny podgląd HTTPS

Ustaw `SHADOW_ADMIN_TOKEN` w sekretach serwera AI Studio i uruchom aplikację ponownie. Wygeneruj go lokalnie poleceniem `openssl rand -hex 32`. Automatyczny podgląd nie wymaga własnego adresu proxy, jeśli środowisko przekazuje zgodne metadane i nagłówki. W przypadku własnego proxy ustaw obie zmienne `SHADOW_PREVIEW_*`. Nie wstawiaj sekretów do kodu, czatu ani zmiennych `VITE_*`.

| Zmienna | Wartość |
| --- | --- |
| NODE_ENV | production |
| PORT | Port przekazany przez środowisko, domyślnie 3000 |
| SHADOW_PREVIEW_ORIGIN | Dokładny adres HTTPS aplikacji w ramce, bez ścieżki i ukośnika na końcu, np. https://panel.example.org |
| SHADOW_PREVIEW_PROXY_IP | Stały adres IP bezpośredniego proxy widziany przez Node |
| SHADOW_ADMIN_TOKEN | Losowy sekret od 32 do 256 znaków ASCII bez spacji. Generuj lokalnie poleceniem openssl rand -hex 32 |
| SHADOW_RUNTIME_STATE_DIR | Trwały prywatny katalog danych poza źródłami i dist |
| SHADOW_KEY_DIRECTORY | Oddzielny trwały katalog kluczy, domyślnie `~/.local/state/anastazja-keys` |

Po kompilacji uruchom `npm start`. W trybie podglądu nie ustawiaj SHADOW_VPN_EXIT_IP ani SHADOW_REQUIRE_DOUBLE_VPN. Używaj jednej instancji zapisującej do danego katalogu. Nietrwały dysk środowiska może utracić dane przy restarcie.

Proxy musi usuwać nagłówki przekazywania od klienta, ustawić X-Forwarded-Proto na https i przekazać prawidłowy Host. Dla lokalnego Host wymagany jest dokładny X-Forwarded-Host. Zapewnij obsługę WebSocket pod /ws/live-transmission i przesyłanie multipart/form-data pod /api/chat/send. Wyłącz logowanie ciał żądań, ciasteczek i tokenów. Nie udostępniaj portu backendu z pominięciem proxy.

W podglądzie dozwolone są ramki z własnego origin, https://aistudio.google.com i https://makersuite.google.com. Jeżeli platforma nie zapewnia wskazanego proxy, trwałego dysku lub wymaganych nagłówków, uruchom aplikację lokalnie albo na własnym serwerze. Samo ustawienie APP_URL lub K_SERVICE nie przyznaje dostępu.

## 3. Czat i załączniki

Kliknij spinacz, zaznacz wiele plików albo przeciągnij je nad pole wiadomości. Kolejny wybór dopisuje pliki do listy. Możesz wkleić obraz ze schowka. Krzyżyk usuwa pozycję przed wysłaniem. Wpisz pytanie, np. „Wyszukaj datę płatności i numer faktury”, po czym naciśnij Enter. Shift+Enter wstawia nowy wiersz. Możesz wysłać same pliki.

Serwer liczy bajty podczas odbioru i szyfruje oryginały w `chat-files`. Maksymalnie 10 plików, do 25 MiB na plik i 50 MiB łącznie. Uwzględnij dodatkowe 128 KiB narzutu formularza na bramie. Odbiór trwa do 120 sekund, z limitem 45 sekund bezczynności. Dwie operacje odbioru i analizy mogą trwać równocześnie. Kliknięcie nazwy w historii pobiera plik przez uwierzytelnione API.

Odczyt działa lokalnie i dotyczy bieżącej wiadomości. W celu ponownej analizy załącz plik jeszcze raz. Serwer nie przekazuje tych wiadomości do Gemini. Dostęp do modelu zewnętrznego wymaga skonfigurowanego klucza i potwierdzenia obu tuneli przez hosta. Podgląd AI Studio korzysta z lokalnej obsługi czatu.

| Format | Zakres analizy |
| --- | --- |
| DOCX | Tekst word/document.xml. Odczyt do 2048 wpisów ZIP i 4 MiB rozpakowanego XML. Bez makr i obrazów osadzonych |
| PDF | Warstwa tekstowa pierwszych 30 stron przez pdftotext. Skany wymagają wcześniejszego OCR |
| JPG, JPEG, PNG, WebP | Tesseract odczytuje napisy. Nie klasyfikuje obiektów na zdjęciach |
| TXT, MD, JSON, CSV | Początkowe 100 000 bajtów UTF-8. JSON i CSV traktowane jak tekst |

Na własnym serwerze Debian lub Ubuntu administrator może zainstalować narzędzia systemowe poniższym poleceniem.

```bash
sudo apt-get install poppler-utils tesseract-ocr tesseract-ocr-pol tesseract-ocr-eng util-linux
```

Wymagane ścieżki to /usr/bin/pdftotext, /usr/bin/tesseract i /usr/bin/prlimit. Aplikacja używa polskiego i angielskiego, jeśli wykryje /usr/share/tesseract-ocr/5/tessdata/pol.traineddata. W przeciwnym razie używa angielskiego. Procesy pomocnicze mają limity czasu, pamięci i wyjścia. Z dokumentów i OCR analizowane jest do 100 000 znaków na plik. Gdy brakuje narzędzi lub tekstu, zapisany oryginał nadal można pobrać. Uszkodzony format lub niedozwolona nazwa mogą spowodować odrzucenie zestawu.

## 4. Przechowywanie i odzyskiwanie danych

Historia zachowuje do 40 wiadomości na kanał. Stan JSON ma limit 2 MiB i zawiera metadane plików oraz odpowiedzi, w tym fragmenty dokumentów. Bajty oryginałów są przechowywane oddzielnie. Usunięcie wiadomości z historii, również w wyniku retencji, powoduje usunięcie powiązanych plików przy zapisie stanu. Nie używaj czatu jako jedynego archiwum.

Przed pierwszym uruchomieniem nowej wersji zatrzymaj procesy zapisujące i wykonaj kopię według instrukcji `scripts/state-backup.mjs` w README. Wersja v2 obejmuje także oryginały powiązane z historią. Przy migracji zachowaj katalog stanu z `.vault-id` oraz osobny katalog kluczy. Jeśli środowisko nie zapewnia trwałego miejsca na oba katalogi, przywracaj dane z archiwum szyfrowanego oddzielnym kluczem. Nie przesyłaj danych, kluczy ani kopii do Git. Pliki nie przechodzą skanowania antywirusowego.

## 5. Mapa kodu dla edytora AI Studio

| Plik | Odpowiedzialność |
| --- | --- |
| metadata.json, index.html | Marka Anastazja_Os, opisy i dokument wejściowy |
| src/App.tsx | Składanie paneli i powiązanie czatu z mostkiem |
| src/components/AnastazjaChatPanel.tsx | Spinacz, lista wybranych plików, schowek, przeciąganie i pobieranie |
| src/components/AnastazjaOsPanel.tsx | Panel wirtualnego systemu |
| src/hooks/useAnastazjaBridge.ts | Synchronizacja stanu, sesja, JSON i FormData |
| src/core/chatFiles.ts | Formaty plików i nazwy |
| src/core/attachmentStore.ts | Prywatne pliki, walidacja, odczyt DOCX, PDF oraz OCR |
| src/core/a100Engine.ts | Lokalna analiza pytań i dobór fragmentów |
| src/core/mitekChatController.ts | Historia, obsługa wiadomości i odpowiedzi |
| server.ts | API, autoryzacja, zapis stanu, WebSocket i obsługa plików |

Marka wyświetlana to Anastazja_Os. Identyfikator pakietu npm używa małych liter anastazja_os. Zachowaj nazwy zmiennych SHADOW_*, nagłówków X-Shadow-*, kanałów i plików danych ze względu na zgodność z dotychczasową instalacją. Nie zastępuj ich masowo podczas refaktoryzacji.

## 6. Kontrola po aktualizacji

1. Uruchom npm run check, node scripts/scan-repository-secrets.mjs i node scripts/audit-dependencies.mjs. Ostatnie polecenie wymaga dostępu do npm i OSV.
2. Zaloguj się i wyślij zwykłą wiadomość. Następnie wybierz kilka dokumentów i zdjęcie, usuń jeden przed wysyłką i zadaj pytanie o konkretny wyraz.
3. Sprawdź pobranie oryginału, odświeżenie strony i zachowanie pliku po restarcie z tym samym katalogiem stanu.
4. Na danych testowych wyczyść czat. Poprzedni identyfikator pliku powinien zwrócić HTTP 404 w bieżącej sesji. Bez sesji żądanie powinno zwrócić 403.

Przy HTTP 403 sprawdź sesję, Host, Origin i adres proxy. Przy HTTP 413 sprawdź limity serwera pośredniczącego. Przy problemach z odczytem sprawdź narzędzia systemowe, typ dokumentu i języki Tesseract. Jeśli zapis stanu zawiedzie, zachowaj kopię katalogu przed restartem i sprawdź pojemność dysku oraz rozmiar JSON.
