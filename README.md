# CWELLORD — Koło Fortuny

Interaktywna strona do losowania opcji na Kole Fortuny w ciemnej stylistyce, z wektorową, animowaną postacią trzymającą dłonie nad kołem.

## Funkcje
- **Ciemny, klimatyczny motyw** — głęboka czerń i ciepłe akcenty antycznego złota dopasowane do szczegółowej wektorowej ilustracji postaci (`assets/cwellord-vector.svg`).
- **Animowana postać wektorowa (rig SVG)** — niezależnie animowane warstwy (tułów, głowa, lewa i prawa dłoń, ruchome źrenice śledzące kursor i koło, naturalne mruganie, złoty błysk oczu oraz wektorowe łuki energii podczas losowania i wygranej).
- **Dowolna liczba opcji** — szybkie dodawanie przyciskiem **`+`** (lub `Enter`), edycja nazw w locie, dodawanie kolejnych pustych wierszy oraz opcja **„Wklej wiele”** do wprowadzenia kilkudziesięciu lub kilkuset pozycji naraz.
- **Unikalny kolor dla każdej opcji** — automatyczny generator barw oparty o złoty kąt (każda opcja otrzymuje odrębny kolor, a kliknięcie kropki pozwala wybrać własny).
- **Regulacja czasu losowania** — domyślnie **5 s**, z szybkimi przyciskami (`2s`, `5s`, `10s`, `15s`, `30s`), suwakiem oraz polem liczbowym (do 120 s).
- **Animacja wygranej** — podświetlenie zwycięskiego wycinka na kole, wybuch konfetti i iskier, dźwiękowy akord oraz okno prezentacji wygranej z opcją ponownego losowania lub usunięcia wylosowanej pozycji z koła.
- **Zapis automatyczny i historia** — lista opcji, ustawienia oraz historia losowań zapisują się lokalnie w przeglądarce (`localStorage`).
- **Własny dźwięk wygranej (`assets/win.mp3`)** — wrzuć swój plik MP3 jako `assets/win.mp3`, aby odtwarzał się przy każdym wyniku losowania (gdy pliku nie ma, gra wbudowany dźwięk zapasowy).

## Uruchomienie
Projekt korzysta z czystego HTML, CSS i JavaScript — nie wymaga budowania ani instalacji zależności:

1. Otwórz plik `index.html` bezpośrednio w przeglądarce **lub**
2. Uruchom lokalny serwer statyczny w folderze projektu:
   ```bash
   python3 -m http.server 8080
   ```
   a następnie wejdź na `http://localhost:8080`.
