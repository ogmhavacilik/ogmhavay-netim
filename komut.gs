/**
 * OGM HAVACILIK - GENEL VERİ ÇEKME SCRİPTİ (V6 - ABSOLUTE ISOLATION)
 * Bu sürümde filtreleme "Tam Eşleşme" esasına dayanır.
 */

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) return jsonError("Post verisi alınamadı.");
    var params = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.openById(params.sheetId);
    var action = (params.action || "getAircraftData").toString().trim();
    var logSsId = "1Fw-l_O3vW45_TZs9GPQ19dt_NF0LagyWez4mVBvu6Bg";

    // Zorunlu saat dilimi ayarı (Europe/Istanbul)
    try {
      ss.setSpreadsheetTimeZone("Europe/Istanbul");
    } catch(e) {}

    // -----------------------------------------------------
    // 🟡 AKSİYON: DOSYA METADATA / SÜRÜM GEÇMİŞİ (REVISIONS)
    // -----------------------------------------------------
    if (action === "getFileMetadata" || action === "getVersionHistory" || action === "getSurumGecmisi" || action === "getFileLastUpdated") {
      var targetFileId = params.sheetId || ss.getId();
      var lastUpdated = "";
      var fileName = "";
      var isoDate = "";
      var lastUser = "";
      var firstSheetDate = "";

      // 0. ÖNCELİK: İlk sayfadaki (1. sıradaki sayfa) veri güncelleme tarihini doğrudan oku
      try {
        var firstSheet = ss.getSheets()[0];
        if (firstSheet) {
          var al1Val = firstSheet.getRange("AL1").getValue();
          if (al1Val instanceof Date && !isNaN(al1Val.getTime())) {
            firstSheetDate = Utilities.formatDate(al1Val, "Europe/Istanbul", "dd.MM.yyyy");
            isoDate = Utilities.formatDate(al1Val, "Europe/Istanbul", "yyyy-MM-dd");
          } else {
            var r1Vals = firstSheet.getRange(1, 1, 1, Math.min(firstSheet.getLastColumn() || 40, 50)).getDisplayValues()[0];
            for (var cIdx = 0; cIdx < r1Vals.length; cIdx++) {
              var val = String(r1Vals[cIdx] || "").trim();
              if (val && (val.match(/^\d{1,2}[\.\/\-]\d{1,2}[\.\/\-]\d{2,4}/) || val.match(/^\d{4}-\d{2}-\d{2}/))) {
                firstSheetDate = val;
                break;
              }
            }
          }
        }
      } catch(eSheet) {}

      // 1. ÖNCELİK: Google Drive Revisions API v3 (E-Tablo Sürüm Geçmişindeki Gerçek Kullanıcı Düzenlemeleri)
      try {
        var token = ScriptApp.getOAuthToken();
        var revUrl = "https://www.googleapis.com/drive/v3/files/" + targetFileId + "/revisions?fields=revisions(id,modifiedTime,lastModifyingUser)&pageSize=1000";
        var res = UrlFetchApp.fetch(revUrl, {
          headers: { "Authorization": "Bearer " + token },
          muteHttpExceptions: true
        });
        if (res.getResponseCode() === 200) {
          var parsed = JSON.parse(res.getContentText());
          if (parsed.revisions && parsed.revisions.length > 0) {
            for (var rIdx = parsed.revisions.length - 1; rIdx >= 0; rIdx--) {
              var rev = parsed.revisions[rIdx];
              if (rev.modifiedTime) {
                var d = new Date(rev.modifiedTime);
                var revDisplay = Utilities.formatDate(d, "Europe/Istanbul", "dd.MM.yyyy HH:mm");
                var revIso = Utilities.formatDate(d, "Europe/Istanbul", "yyyy-MM-dd");

                if (firstSheetDate) {
                  var timePart = Utilities.formatDate(d, "Europe/Istanbul", "HH:mm");
                  lastUpdated = firstSheetDate.indexOf(":") === -1 ? (firstSheetDate + " " + timePart) : firstSheetDate;
                } else {
                  lastUpdated = revDisplay;
                  isoDate = revIso;
                }
                lastUser = (rev.lastModifyingUser && rev.lastModifyingUser.displayName) || "";
                break;
              }
            }
          }
        }
      } catch (errRev) {
        Logger.log("Revisions API v3 hatası: " + errRev);
      }

      // 2. YEDEK: Drive Advanced Service v2
      if (!lastUpdated) {
        try {
          if (typeof Drive !== "undefined" && Drive.Revisions && Drive.Revisions.list) {
            var revs = Drive.Revisions.list(targetFileId);
            if (revs && revs.items && revs.items.length > 0) {
              var lastItem = revs.items[revs.items.length - 1];
              var d2 = new Date(lastItem.modifiedDate);
              var d2Display = Utilities.formatDate(d2, "Europe/Istanbul", "dd.MM.yyyy HH:mm");
              var d2Iso = Utilities.formatDate(d2, "Europe/Istanbul", "yyyy-MM-dd");
              if (firstSheetDate) {
                var timePart2 = Utilities.formatDate(d2, "Europe/Istanbul", "HH:mm");
                lastUpdated = firstSheetDate.indexOf(":") === -1 ? (firstSheetDate + " " + timePart2) : firstSheetDate;
              } else {
                lastUpdated = d2Display;
                isoDate = d2Iso;
              }
              lastUser = lastItem.lastModifyingUserName || "";
            }
          }
        } catch (errDriveV2) {
          Logger.log("Drive v2 revisions hatası: " + errDriveV2);
        }
      }

      // 3. YEDEK: DriveApp.getFileById (Dosya genel son değişiklik)
      if (!lastUpdated) {
        if (firstSheetDate) {
          lastUpdated = firstSheetDate;
        } else {
          try {
            var file = DriveApp.getFileById(targetFileId);
            fileName = file.getName();
            var lu = file.getLastUpdated();
            lastUpdated = Utilities.formatDate(lu, "Europe/Istanbul", "dd.MM.yyyy HH:mm");
            isoDate = Utilities.formatDate(lu, "Europe/Istanbul", "yyyy-MM-dd");
          } catch (err) {
            try {
              var lu2 = DriveApp.getFileById(ss.getId()).getLastUpdated();
              lastUpdated = Utilities.formatDate(lu2, "Europe/Istanbul", "dd.MM.yyyy HH:mm");
              isoDate = Utilities.formatDate(lu2, "Europe/Istanbul", "yyyy-MM-dd");
            } catch (err2) {
              lastUpdated = Utilities.formatDate(new Date(), "Europe/Istanbul", "dd.MM.yyyy HH:mm");
              isoDate = Utilities.formatDate(new Date(), "Europe/Istanbul", "yyyy-MM-dd");
            }
          }
        }
      }

      try {
        if (!fileName) {
          fileName = DriveApp.getFileById(targetFileId).getName();
        }
      } catch (e) {
        fileName = ss.getName();
      }

      return jsonSuccess({
        sheetId: targetFileId,
        name: fileName,
        lastUpdated: lastUpdated,
        isoDate: isoDate,
        lastUser: lastUser
      });
    }

    // -----------------------------------------------------
    // 🔵 AKSİYON: ÖPL VERİSİ (ARŞİV) SORGULAMA
    // -----------------------------------------------------
    if (action === "getOPLData") {
      var searchKuyruk = String(params.kuyrukNo || "").trim().toUpperCase();
      var cleanSearch = searchKuyruk.replace(/[-\s]/g, ""); // Örn: "OR2021"
      
      var sheet = findSheet(ss, "ÖPL") || findSheet(ss, "Ö.P.L.");
      if (!sheet) return jsonError("ÖPL sayfası bulunamadı.");

      var headers = sheet.getRange("A2:AB2").getDisplayValues()[0];
      var dataRange = sheet.getRange("A3:AB1236");
      var dataValues = dataRange.getDisplayValues();
      
      // B ve C sütunlarındaki birleşmiş alanları tek seferde al (Performans için)
      var colBRanges = sheet.getRange("B3:B1236").getMergedRanges();
      var colCRanges = sheet.getRange("C3:C1236").getMergedRanges();

      var results = [];

      for (var i = 0; i < dataValues.length; i++) {
        var rowIndex = i + 3; 
        var row = dataValues[i];
        
        // 1. SATIR SAHİBİNİ TESPİT ET
        var rawB = String(row[1] || "").trim().toUpperCase(); 
        var rawC = String(row[2] || "").trim().toUpperCase(); 
        var ownerB = rawB;
        var ownerC = rawC;
        var isMerged = false;

        // Merge Kontrolü (B sütunu - Kuyruk No ana kaynağı)
        if (ownerB === "") {
          for (var m = 0; m < colBRanges.length; m++) {
            var mr = colBRanges[m];
            if (rowIndex >= mr.getRow() && rowIndex <= mr.getLastRow()) {
              ownerB = mr.getDisplayValue().trim().toUpperCase();
              isMerged = true; break;
            }
          }
        }
        // Merge Kontrolü (C sütunu - Alternatif kaynak)
        if (ownerC === "") {
          for (var m = 0; m < colCRanges.length; m++) {
            var mr = colCRanges[m];
            if (rowIndex >= mr.getRow() && rowIndex <= mr.getLastRow()) {
              ownerC = mr.getDisplayValue().trim().toUpperCase();
              isMerged = true; break;
            }
          }
        }

        // 2. KESİN FİLTRELEME (TAM EŞİTLİK ŞARTI)
        var cleanB = ownerB.replace(/[-\s]/g, "");
        var cleanC = ownerC.replace(/[-\s]/g, "");
        
        // Eğer aranan uçak varsa ve sahibi bu uçak değilse (TAM EŞİTLİK), satırı atla
        if (cleanSearch !== "") {
          // Önemli: 'indexOf' yerine '===' kullanıyoruz. 
          // Böylece "OR2021" ararken içinde "20" geçen "OR2023" asla gelmez.
          if (cleanB !== cleanSearch && cleanC !== cleanSearch) {
             continue; 
          }
        } else {
          // Arama yoksa ve satır tamamen boşsa (sahipsizse) atla
          if (cleanB === "" && cleanC === "") continue;
        }

        // 3. VERİ KONTROLÜ (Boş ara satırları ele)
        var hasContent = false;
        for (var k = 3; k < row.length; k++) {
          var val = String(row[k] || "").trim();
          if (val !== "" && val !== "-" && val !== "0" && val !== "00:00") {
            hasContent = true; break;
          }
        }

        if (hasContent) {
          var obj = { "IS_MERGED_RECORD": isMerged ? "BİRLEŞİK" : "" };
          for (var c = 0; c < headers.length; c++) {
            var hName = String(headers[c] || "KOLON_" + (c + 1)).trim();
            // Tabloya her zaman güncel (merged ise üstten gelen) sahip ismini yaz
            if (c === 1) obj[hName] = ownerB;
            else if (c === 2) obj[hName] = ownerC;
            else obj[hName] = row[c] || "";
          }
          results.push(obj);
        }
      }
      return jsonSuccess(results);
    }

    // -----------------------------------------------------
    // 🟠 AKSİYON: GÜN İÇİ FAALİYET KAYDI
    // -----------------------------------------------------
    if (action === "saveIntraDayActivity") {
      var logSs = SpreadsheetApp.openById(logSsId);
      var logSheet = findSheet(logSs, "Saatlik Faaliyet Günlüğü");
      if (!logSheet) {
        logSheet = logSs.insertSheet("Saatlik Faaliyet Günlüğü");
        logSheet.appendRow(["ID", "TARİH", "KUYRUK NO", "TİP", "BAŞLANGIÇ SAATİ", "BİTİŞ SAATİ", "DURUM", "AÇIKLAMA", "KAYIT TARİHİ"]);
        logSheet.getRange("A1:I1").setFontWeight("bold").setBackground("#fce5cd").setBorder(true, true, true, true, true, true);
      }
      
      var dataObj = params.data || {};
      var dateVal = dataObj.date || params.tarih || "";
      if (dateVal.includes('-')) {
        var p = dateVal.split('-');
        if (p[0].length === 4) dateVal = p[2] + "." + p[1] + "." + p[0];
      }
      var tarih = dateVal || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd.MM.yyyy");
      var kNo = dataObj.kuyrukNo || params.kuyrukNo || "";
      var tip = dataObj.tip || params.tip || "";
      var bSaat = dataObj.startTime || params.baslangicSaati || "";
      var bitSaat = dataObj.endTime || params.bitisSaati || "";
      var durum = dataObj.status || params.durum || "";
      var aciklama = dataObj.description || params.aciklama || "";
      var id = params.id || (tarih + "_" + kNo + "_" + bSaat);
      var kayitTarihi = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd.MM.yyyy HH:mm:ss");

      var dataRows = logSheet.getDataRange().getValues();
      var existingRow = -1;
      for (var i = 1; i < dataRows.length; i++) {
        if (String(dataRows[i][0]) === id) {
          existingRow = i + 1;
          break;
        }
      }

      if (existingRow !== -1) {
        logSheet.getRange(existingRow, 1, 1, 9).setValues([[
          id, tarih, kNo, tip, bSaat, bitSaat, durum, aciklama, kayitTarihi
        ]]);
      } else {
        logSheet.appendRow([id, tarih, kNo, tip, bSaat, bitSaat, durum, aciklama, kayitTarihi]);
      }
      return jsonSuccess({ id: id });
    }

    // -----------------------------------------------------
    // 🟠 AKSİYON: MAİL ALICI YÖNETİMİ
    // -----------------------------------------------------
    if (action === "saveMailRecipient") {
      var mailSheet = findSheet(ss, "mail log");
      var expectedHeaders = [
        "ID",
        "PERSONEL ADI",
        "PERSONEL MAİL ADRESİ",
        "MAİL GÖNDERME TÜRÜ",
        "SAAT",
        "GÜN SEÇENEĞİ",
        "GÖNDERİLECEK MAİLİN EKİ",
        "SON GÖNDERİM",
      ];

      if (!mailSheet) {
        mailSheet = ss.insertSheet("mail log");
        mailSheet.appendRow(expectedHeaders);
        mailSheet
          .getRange("A1:H1")
          .setFontWeight("bold")
          .setBackground("#d9ead3")
          .setBorder(true, true, true, true, true, true);
      }

      var id = params.id || Utilities.getUuid();
      var name = params.name || "";
      var email = params.email || "";
      var type = params.type || "MANUEL";
      var time = params.time || "";
      var days = params.days || "";
      var attachments = params.attachments || "";

      var data = mailSheet.getDataRange().getValues();
      var foundRow = -1;
      for (var i = 1; i < data.length; i++) {
        if (data[i][0] == id) {
          foundRow = i + 1;
          break;
        }
      }

      var rowData = [id, name, email, type, time, days, attachments, ""];
      if (foundRow > 0) {
        // Mevcut kaydı güncelle (SON GÖNDERİM'i koru)
        rowData[7] = data[foundRow - 1][7];
        mailSheet.getRange(foundRow, 1, 1, 8).setValues([rowData]);
        mailSheet.getRange(foundRow, 5).setNote("BASE:" + time);
        mailSheet.getRange(foundRow, 5).setNumberFormat("@");
      } else {
        // Yeni kayıt ekle
        mailSheet.appendRow(rowData);
        var lastR = mailSheet.getLastRow();
        mailSheet.getRange(lastR, 5).setNote("BASE:" + time);
        mailSheet.getRange(lastR, 5).setNumberFormat("@");
      }
      return jsonSuccess({ id: id });
    }

    if (action === "cleanupAllLogs") {
      var logSs = SpreadsheetApp.openById(logSsId);
      var logSheet = findSheet(logSs, "Envanter Log");
      var faalLogSheet = findSheet(logSs, "Faaliyet Log");
      var cleanupResult = "Cleanup completed: ";

      var normalizeDate = function(d) {
        if (!d) return "";
        if (d instanceof Date) return Utilities.formatDate(d, "GMT+3", "dd.MM.yyyy");
        var s = String(d).trim();
        if (s.includes('-')) {
          var p = s.split('-');
          if (p[0].length === 4) return p[2] + "." + p[1] + "." + p[0];
        }
        return s;
      };

      if (logSheet) {
        var data = logSheet.getDataRange().getValues();
        var seen = {};
        var toDelete = [];
        for (var i = data.length - 1; i >= 1; i--) {
          var date = normalizeDate(data[i][1]);
          var tail = String(data[i][2]).trim().toUpperCase();
          if (!date || !tail) continue;
          var key = date + "_" + tail;
          if (seen[key]) {
            toDelete.push(i + 1);
          } else {
            seen[key] = true;
          }
        }
        toDelete.sort(function(a, b) { return b - a; });
        toDelete.forEach(function(row) { logSheet.deleteRow(row); });
        cleanupResult += "Envanter Log: " + toDelete.length + " removed. ";
      }

      if (faalLogSheet) {
        var data = faalLogSheet.getDataRange().getValues();
        var seen = {};
        var toDelete = [];
        for (var i = data.length - 1; i >= 1; i--) {
          var date = normalizeDate(data[i][1]);
          var tail = String(data[i][2]).trim().toUpperCase();
          if (!date || !tail) continue;
          var key = date + "_" + tail;
          if (seen[key]) {
            toDelete.push(i + 1);
          } else {
            seen[key] = true;
          }
        }
        toDelete.sort(function(a, b) { return b - a; });
        toDelete.forEach(function(row) { faalLogSheet.deleteRow(row); });
        cleanupResult += "Faaliyet Log: " + toDelete.length + " removed.";
      }
      return jsonSuccess(cleanupResult);
    }

    // 🔵 AKSİYON: FAALİYET LOGU ÇEKME
    if (action === "getFaaliyetLog") {
      var logSs = SpreadsheetApp.openById(logSsId);
      var faalLogSheet = findSheet(logSs, "Faaliyet Log");
      var intraDaySheet = findSheet(logSs, "Saatlik Faaliyet Günlüğü");

      var results = [];
      if (faalLogSheet) {
        var data = faalLogSheet.getDataRange().getValues();
        for (var i = 1; i < data.length; i++) {
          var row = data[i];
          if (!row[1] && !row[2]) continue;

          var tarihVal = row[1];
          var tarihStr = "";
          if (tarihVal instanceof Date) {
            tarihStr = Utilities.formatDate(
              tarihVal,
              ss.getSpreadsheetTimeZone(),
              "dd.MM.yyyy",
            );
          } else {
            tarihStr = String(tarihVal).trim();
          }

          results.push({
            id: String(row[0]).trim(),
            tarih: tarihStr,
            kuyrukNo: String(row[2] || "").trim(),
            tip: String(row[3] || "").trim(),
            durum: String(row[4] || "").trim(),
            analizKodu: row[5] ? String(row[5]).trim() : "",
          });
        }
      }

      var intraDayResults = [];
      if (intraDaySheet) {
        var intraData = intraDaySheet.getDataRange().getValues();
        for (var j = 1; j < intraData.length; j++) {
          var iRow = intraData[j];
          if (!iRow[1] && !iRow[2]) continue; // Skip if both Tarih and Kuyruk No are empty

          var iTarihVal = iRow[1];
          var iTarihStr = "";
          if (iTarihVal instanceof Date) {
            iTarihStr = Utilities.formatDate(
              iTarihVal,
              ss.getSpreadsheetTimeZone(),
              "yyyy-MM-dd",
            );
          } else {
            iTarihStr = String(iTarihVal).trim();
          }

          intraDayResults.push({
            id: String(iRow[0]).trim(),
            tarih: iTarihStr,
            kuyrukNo: String(iRow[2] || "").trim(),
            tip: String(iRow[3] || "").trim(),
            startTime: String(iRow[4] || "").trim(),
            endTime: String(iRow[5] || "").trim(),
            status: String(iRow[6] || "").trim(),
            description: String(iRow[7] || "").trim(),
          });
        }
      }

      var envanterResults = [];
      var envanterSheet = findSheet(logSs, "Envanter Log");
      if (envanterSheet) {
        var envData = envanterSheet.getDataRange().getDisplayValues();
        for (var k = 1; k < envData.length; k++) {
          var eRow = envData[k];
          if (!eRow[1] && !eRow[2]) continue;

          var eTarihStr = String(eRow[1]).trim();
          envanterResults.push({
            id: String(eRow[0]).trim(),
            tarih: eTarihStr,
            kuyrukNo: String(eRow[2] || "").trim(),
            govdeUcusSaati: eRow[4],
            faydaliSaat: eRow[5],
            konum: String(eRow[6] || "").trim(),
            durum: String(eRow[7] || "").trim(),
            durumAyrintisi: String(eRow[8] || "").trim(),
            aciklama: String(eRow[9] || "").trim(),
            bakimTuru: String(eRow[11] || "").trim(),
          });
        }
      }

      return jsonSuccess({
        faaliyetLog: results,
        intraDayLog: intraDayResults,
        envanterLog: envanterResults,
      });
    }

    // 🔵 AKSİYON: LOG GÜNCELLEME (Analiz Kodu vb.)
    if (action === "updateLogEntry") {
      var logSs = SpreadsheetApp.openById(logSsId);
      var faalLogSheet = findSheet(logSs, "Faaliyet Log");
      if (!faalLogSheet) return jsonError("Faaliyet Log sayfası bulunamadı.");

      var kuyrukNo = String(params.kuyrukNo || "").trim();
      var dateStr = String(params.date || "").trim(); // dd.MM.yyyy
      var newCode = String(params.newCode || "").trim();
      var id = dateStr + "_" + kuyrukNo;

      var data = faalLogSheet.getRange("A:A").getValues();
      for (var i = 1; i < data.length; i++) {
        if (String(data[i][0]).trim() === id) {
          faalLogSheet.getRange(i + 1, 6).setValue(newCode);
          return jsonSuccess("Log güncellendi: " + id + " -> " + newCode);
        }
      }

      var bugun = new Date();
      var bugunStr = Utilities.formatDate(
        bugun,
        Session.getScriptTimeZone(),
        "dd.MM.yyyy",
      );
      if (dateStr === bugunStr) {
        faalLogSheet.appendRow([
          id,
          dateStr,
          kuyrukNo,
          params.tip || "",
          "MANUEL GÜNCELLEME",
          newCode,
        ]);
        return jsonSuccess("Yeni log girişi oluşturuldu: " + id);
      }

      return jsonError("Güncellenecek log kaydı bulunamadı: " + id);
    }

    // 🔵 AKSİYON: TEKİL HAVA ARACI LOGLAMA
    if (action === "logSingleAircraftActivity") {
      var logSs = SpreadsheetApp.openById(logSsId);
      var aircraftData = params.data || {};
      if (!aircraftData.kuyrukNo) return jsonError("Kuyruk no eksik.");
      
      saveLogsToSheets(logSs, [aircraftData], params.date || params.tarih);
      return jsonSuccess("Log başarıyla kaydedildi.");
    }

    // 🔵 AKSİYON: TÜM FİLO LOGLAMA (App.tsx'den gelir)
    if (action === "logAllAircraftActivity") {
      var logSs = SpreadsheetApp.openById(logSsId);
      var fleetData = params.fleetData;
      if (!fleetData || !Array.isArray(fleetData)) return jsonError("Filo verisi eksik.");
      
      saveLogsToSheets(logSs, fleetData, params.date);
      return jsonSuccess("Tüm filo logları başarıyla işlendi.");
    }

    if (action === "getMailRecipients") {
      var mailSheet = findSheet(ss, "mail log");
      if (!mailSheet) return jsonSuccess([]);
      
      var data = mailSheet.getDataRange().getDisplayValues();
      var headers = data[0];
      var recipients = [];
      
      for (var i = 1; i < data.length; i++) {
        var obj = {};
        for (var j = 0; j < headers.length; j++) {
          obj[headers[j]] = data[i][j];
        }
        recipients.push(obj);
      }
      return jsonSuccess(recipients);
    }

    if (action === "deleteMailRecipient") {
      var mailSheet = findSheet(ss, "mail log");
      if (!mailSheet) return jsonError("Sayfa bulunamadı.");
      
      var idToDelete = params.id;
      var data = mailSheet.getDataRange().getValues();
      for (var i = 1; i < data.length; i++) {
        if (data[i][0] == idToDelete) {
          mailSheet.deleteRow(i + 1);
          return jsonSuccess("Silindi");
        }
      }
      return jsonError("Alıcı bulunamadı.");
    }

    if (action === "sendManualEmail") {
      var recipientId = String(params.id || "").trim();
      var customAttachments = params.customAttachments || [];
      var mailSheet = findSheet(ss, "mail log");
      if (!mailSheet) return jsonError("Alıcı listesi bulunamadı.");

      var data = mailSheet.getDataRange().getDisplayValues();
      var headers = data[0].map(function (h) {
        return String(h || "").trim();
      });
      var recipient = null;
      for (var i = 1; i < data.length; i++) {
        if (String(data[i][0] || "").trim() === recipientId) {
          recipient = {};
          for (var j = 0; j < headers.length; j++) {
            recipient[headers[j]] = data[i][j];
          }
          break;
        }
      }

      if (!recipient)
        return jsonError("Alıcı bulunamadı. Aranan ID: " + recipientId);

      var targetEmail = String(recipient["PERSONEL MAİL ADRESİ"] || "").trim().toLowerCase();
      var matchingRecipients = [];
      var emailColIdx = headers.indexOf("PERSONEL MAİL ADRESİ");

      for (var i = 1; i < data.length; i++) {
        var recEmail = String(data[i][emailColIdx] || "").trim().toLowerCase();
        if (recEmail === targetEmail) {
          var recObj = {};
          for (var j = 0; j < headers.length; j++) {
            recObj[headers[j]] = data[i][j];
          }
          matchingRecipients.push(recObj);
        }
      }

      // 1 ek olandan çoklu ek olana doğru sırala (Artan sırada)
      matchingRecipients.sort(function(a, b) {
        var aAtts = String(a["GÖNDERİLECEK MAİLİN EKİ"] || "").split(',').filter(Boolean).length;
        var bAtts = String(b["GÖNDERİLECEK MAİLİN EKİ"] || "").split(',').filter(Boolean).length;
        return aAtts - bAtts;
      });

      var sentCount = 0;
      var lastError = "";
      for (var k = 0; k < matchingRecipients.length; k++) {
        var resSend = sendReportEmail(matchingRecipients[k], customAttachments, ss);
        if (resSend && resSend.sent) {
          sentCount++;
        } else if (resSend && resSend.error) {
          lastError = resSend.error;
        }
        Utilities.sleep(1000);
      }

      if (sentCount === 0) {
        return jsonError(lastError || "E-posta eki oluşturulamadı veya gönderilemedi.");
      }

      return jsonSuccess({
        message: "E-posta(lar) başarıyla gönderildi (" + sentCount + " adet).",
        sentCount: sentCount
      });
    }

    if (action === "testMail") {
      var email = params.email;
      if (!email) return jsonError("E-posta adresi belirtilmedi.");

      // Test mailini tüm eklerle gönder
      var testRecipient = {
        "PERSONEL ADI": "Test Kullanıcısı",
        "PERSONEL MAİL ADRESİ": email,
        "GÖNDERİLECEK MAİLİN EKİ": "ENVANTER HAVA ARAÇLARI GÜNLÜK DURUM RAPORU,FAALİYET ÇİZELGESİ,HAVA ARACI EXCELİ (ONLİNE)",
      };

      try {
        var testRes = sendReportEmail(testRecipient, [], ss);
        if (!testRes || !testRes.sent) {
          return jsonError((testRes && testRes.error) || "Test e-postası ekleri oluşturulamadı.");
        }
        return jsonSuccess("Test e-postası gönderildi (" + testRes.attachmentCount + " ek).");
      } catch (e) {
        return jsonError("Test maili hatası: " + e.toString());
      }
    }

    // 🟢 ENVANTER AKSİYONU (App.tsx için)
    if (action === "getRawData") {
      var sheetName = params.sheetName;
      var sheet = sheetName ? ss.getSheetByName(sheetName) : ss.getSheets()[0];
      if (!sheet) return jsonError("Sayfa bulunamadı.");
      var range = params.range || "A1:AL200";
      var values = sheet.getRange(range).getDisplayValues();
      return ContentService.createTextOutput(JSON.stringify(values)).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "getAircraftData") {
      var sheetName = params.sheetName;
      var sheet = sheetName ? ss.getSheetByName(sheetName) : ss.getSheets()[0];
      if (!sheet) return jsonError("Sayfa bulunamadı.");
      var mapping = params.mapping;
      var rawData = {};
      
      // Use getDisplayValues for everything to match what the user sees in the sheet
      // This avoids timezone shifts and duration wrapping issues
      Object.keys(mapping).forEach(function(key) {
        rawData[key] = sheet.getRange(mapping[key]).getDisplayValues();
      });

      var isAT802Sheet = params.aircraftType === 'AT-802' || params.fetchTechnicalDetails || (sheet.getName().toUpperCase().indexOf('GÜNLÜK DURUM') !== -1);
      var at802Headers = isAT802Sheet ? resolveAT802HeadersGS(sheet) : null;
      var at802Rows = isAT802Sheet ? sheet.getRange("A3:AO18").getDisplayValues() : null;
      
      var numRows = rawData.kuyrukNo.length;
      var inventoryResults = [];

      // AT-802 için Geliş Tarihi lookup tablosunu çek
      var lookupData = null;
      if (isAT802Sheet) {
        try {
          lookupData = {
            keys: sheet.getRange("S24:S45").getDisplayValues(),
            vals: sheet.getRange("T24:U45").getDisplayValues()
          };
        } catch (e) {}
      }

      for (var i = 0; i < numRows; i++) {
        var item = {};
        Object.keys(rawData).forEach(function(key) {
          var rowVals = rawData[key][i];
          item[key] = rowVals.length === 1 ? rowVals[0] : rowVals;
        });

        if (isAT802Sheet && at802Headers && at802Rows && at802Rows[i]) {
          var hRow = at802Rows[i];
          if (hRow[at802Headers.kNo]) item.kuyrukNo = hRow[at802Headers.kNo];
          item.durum = hRow[at802Headers.durum];
          item.durumAyrintisi = hRow[at802Headers.detail];
          item.konum = hRow[at802Headers.loc];
          item.govdeUcusSaati = hRow[at802Headers.gHour];
          item.aciklama = hRow[at802Headers.desc];
          item.bakimTakvimTarih = hRow[at802Headers.yillikBakim];
          item.frdsTestDateMain = hRow[at802Headers.aylikBakim];
          item.faydaliSaat = at802Headers.fHourCols.map(function(colIdx) { return hRow[colIdx]; });
        }
        
        if (item.kuyrukNo && String(item.kuyrukNo).trim() !== "") {
          // AT-802 için teknik detayları bireysel sayfalardan çek
          if (params.fetchTechnicalDetails || params.aircraftType === 'AT-802') {
            var kNo = String(item.kuyrukNo).trim();
            var match = kNo.match(/OR-\d+/i);
            if (match) {
              kNo = match[0].toUpperCase();
            }
            var techSheetName = kNo + " Genel";
            var techSheet = ss.getSheetByName(techSheetName);
            if (techSheet) {
              try {
                item.acTT = techSheet.getRange("B11").getDisplayValue();
                item.landings = techSheet.getRange("E11").getDisplayValue();
                item.engineStarts = techSheet.getRange("F15").getDisplayValue();
                item.engineFlights = techSheet.getRange("H15").getDisplayValue();
                item.propeller = techSheet.getRange("B19").getDisplayValue();
                
                var frdsCell = "M10";
                var motorCell = "J16:P16";
                
                if (kNo === "OR-2023") { frdsCell = "L9"; motorCell = "J15:P15"; }
                else if (kNo === "OR-2024") { frdsCell = "M7"; motorCell = "K13:Q13"; }
                else if (kNo === "OR-2025") { frdsCell = "L8"; motorCell = "J14:P14"; }
                else if (kNo === "OR-2026") { frdsCell = "L8"; motorCell = "J14:P14"; }
                else if (kNo === "OR-2027") { frdsCell = "N12"; motorCell = "K19:Q19"; }
                else if (kNo === "OR-2030") { frdsCell = "N11"; motorCell = "K17:Q17"; }
                else if (kNo === "OR-2031") { frdsCell = "N11"; motorCell = "K17:Q17"; }
                else if (kNo === "OR-2028") { frdsCell = "M8"; motorCell = "J14:P14"; }
                else if (kNo === "OR-2037") { frdsCell = "M12"; motorCell = "J18:P18"; }
                
                item.frdsTestDate = getFirstNonEmpty(techSheet, frdsCell);
                item.motorRunDate = getFirstNonEmpty(techSheet, motorCell);
              } catch (e) {
                item.techError = e.toString();
              }
            }

            // Geliş Tarihi Lookup
            if (lookupData) {
              var searchKNo = kNo.toUpperCase();
              for (var k = 0; k < lookupData.keys.length; k++) {
                var keyStr = String(lookupData.keys[k][0]).toUpperCase();
                if (keyStr.indexOf(searchKNo) === 0) {
                  item.gelisTarihi = lookupData.vals[k][0] || lookupData.vals[k][1];
                  break;
                }
              }
            }
          }
          inventoryResults.push(item);
        }
      }
      return jsonSuccess(inventoryResults);
    }

    // 🟡 SENKRONİZASYON AKSİYONU
    if (action === "sync") {
      return jsonSuccess({ message: "Senkronizasyon kanalı aktif." });
    }

    // 🟡 PDF EXPORT AKSİYONU (GÜNLÜK DURUM RAPORU)
    if (action === "exportAT802PDF") {
      try {
        var sheet = findSheet(ss, "GÜNLÜK DURUM");
        if (!sheet) return jsonError("GÜNLÜK DURUM sayfası bulunamadı.");
        
        var gid = sheet.getSheetId();
        // Range: A1:AL18 as per user request
        var url = "https://docs.google.com/spreadsheets/d/" + ss.getId() + "/export?format=pdf&gid=" + gid + "&range=A1:AM18&portrait=false&scale=4&top_margin=0.25&bottom_margin=0.25&left_margin=0.25&right_margin=0.25&gridlines=false&horizontal_alignment=CENTER&vertical_alignment=CENTER";
        
        var token = ScriptApp.getOAuthToken();
        var response = UrlFetchApp.fetch(url, {
          headers: { 'Authorization': 'Bearer ' + token }
        });
        
        var blob = response.getBlob();
        var base64 = Utilities.base64Encode(blob.getBytes());
        return jsonSuccess({
          filename: "AT802_Gunluk_Durum_" + Utilities.formatDate(new Date(), "GMT+3", "yyyy-MM-dd") + ".pdf",
          base64: base64
        });
      } catch (e) {
        return jsonError("PDF oluşturma hatası: " + e.toString());
      }
    }

    // 🟡 PDF EXPORT AKSİYONU (AT-802 ÇIKTI / 100 SAAT TAKİP)
    if (action === "exportAT802CiktiPDF") {
      try {
        var sheet = findSheet(ss, "ÇIKTI");
        if (!sheet) return jsonError("ÇIKTI sayfası bulunamadı.");
        
        var gid = sheet.getSheetId();
        // A1:AM18 range as per user request - Landscape, Fit to Page, Centered
        var url = "https://docs.google.com/spreadsheets/d/" + ss.getId() + "/export?format=pdf&gid=" + gid + "&range=A1:AM18&portrait=false&scale=4&top_margin=0.25&bottom_margin=0.25&left_margin=0.25&right_margin=0.25&gridlines=false&horizontal_alignment=CENTER&vertical_alignment=CENTER";
        
        var token = ScriptApp.getOAuthToken();
        var response = UrlFetchApp.fetch(url, {
          headers: { 'Authorization': 'Bearer ' + token }
        });
        
        var blob = response.getBlob();
        var base64 = Utilities.base64Encode(blob.getBytes());
        return jsonSuccess({
          filename: "AT802_100_Saat_Takip_" + Utilities.formatDate(new Date(), "GMT+3", "yyyy-MM-dd") + ".pdf",
          base64: base64
        });
      } catch (e) {
        return jsonError("PDF oluşturma hatası: " + e.toString());
      }
    }

    // 🟡 ÖZEL VERİ ÇEKME AKSİYONU (AT-802 Step 1 için)
    if (action === "getAircraftSpecificData") {
      var kNo = String(params.kuyrukNo).trim();
      var match = kNo.match(/OR-\d+/i);
      if (match) {
        kNo = match[0].toUpperCase();
      }
      var techSheetName = kNo + " Genel";
      var techSheet = ss.getSheetByName(techSheetName);
      if (!techSheet) return jsonError("Teknik sayfa bulunamadı: " + techSheetName);
      
      var data = {};
      try {
        data.acTT = techSheet.getRange("B11").getDisplayValue();
        data.landings = techSheet.getRange("E11").getDisplayValue();
        data.starts = techSheet.getRange("F15").getDisplayValue();
        data.flights = techSheet.getRange("H15").getDisplayValue();
        data.propeller = techSheet.getRange("B19").getDisplayValue();
        
        var frdsCell = "M10";
        var motorCell = "J16:P16";
        
        if (kNo === "OR-2023") { frdsCell = "L9"; motorCell = "J15:P15"; }
        else if (kNo === "OR-2024") { frdsCell = "M7"; motorCell = "K13:Q13"; }
        else if (kNo === "OR-2025") { frdsCell = "L8"; motorCell = "J14:P14"; }
        else if (kNo === "OR-2026") { frdsCell = "L8"; motorCell = "J14:P14"; }
        else if (kNo === "OR-2027") { frdsCell = "N12"; motorCell = "K19:Q19"; }
        else if (kNo === "OR-2030") { frdsCell = "N11"; motorCell = "K17:Q17"; }
        else if (kNo === "OR-2031") { frdsCell = "N11"; motorCell = "K17:Q17"; }
        else if (kNo === "OR-2028") { frdsCell = "M8"; motorCell = "J14:P14"; }
        else if (kNo === "OR-2037") { frdsCell = "M12"; motorCell = "J18:P18"; }
        
        data.frdsTest = getFirstNonEmpty(techSheet, frdsCell);
        data.motorCalisma = getFirstNonEmpty(techSheet, motorCell);
      } catch (e) {
        return jsonError("Veri okuma hatası: " + e.toString());
      }
      return jsonSuccess(data);
    }

    // 🟡 EXCEL YÜKLEME AKSİYONU
    if (action === "replaceEntireSpreadsheet") {
      var fileData = params.fileData; // base64 string
      if (!fileData) return jsonError("Dosya verisi eksik.");
      
      try {
        var decodedData = Utilities.base64Decode(fileData.split(',')[1] || fileData);
        var blob = Utilities.newBlob(decodedData, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'temp.xlsx');
        
        // Google Drive API kullanarak dosyayı dönüştür ve mevcut ID'nin üzerine yaz
        var fileId = ss.getId();
        Drive.Files.update({
          title: ss.getName(),
          mimeType: MimeType.GOOGLE_SHEETS
        }, fileId, blob);
        
        return jsonSuccess("Excel başarıyla yüklendi.");
      } catch (e) {
        return jsonError("Excel yükleme hatası: " + e.toString());
      }
    }


    // 🟡 AT-802 BAKIM TAKİP VERİSİ SORGULAMA (A4:F35)
    if (action === "getAT802BakimTakipData") {
      var kNo = String(params.kuyrukNo || "").trim();
      var digits = kNo.replace(/\D/g, "");
      var cleanKNo = kNo.replace(/[-\s]/g, "").toUpperCase();

      var targetSheet = null;
      var allSheets = ss.getSheets();

      for (var s = 0; s < allSheets.length; s++) {
        var sName = allSheets[s].getName().trim();
        var sNameNorm = sName.replace(/[\s\.-]/g, "").toLocaleUpperCase("tr-TR");
        if (digits && sNameNorm.indexOf(digits) !== -1 && (sNameNorm.indexOf("BAKIM") !== -1 || sNameNorm.indexOf("TAKIP") !== -1)) {
          targetSheet = allSheets[s];
          break;
        }
      }
      if (!targetSheet && digits) {
        for (var s = 0; s < allSheets.length; s++) {
          var sNameNorm = allSheets[s].getName().replace(/[\s\.-]/g, "").toLocaleUpperCase("tr-TR");
          if (sNameNorm.indexOf(digits) !== -1) {
            targetSheet = allSheets[s];
            break;
          }
        }
      }
      if (!targetSheet) {
        for (var s = 0; s < allSheets.length; s++) {
          var sNameNorm = allSheets[s].getName().replace(/[\s\.-]/g, "").toLocaleUpperCase("tr-TR");
          if (sNameNorm.indexOf(cleanKNo) !== -1) {
            targetSheet = allSheets[s];
            break;
          }
        }
      }

      if (!targetSheet) {
        return jsonError("Sayfa bulunamadı: " + kNo + " Bakım Takip");
      }

      try {
        var headVals = targetSheet.getRange("A1:F2").getDisplayValues();
        var headerInfo = {
          registration: headVals[1][0] || kNo,
          programRef: headVals[1][1] || "",
          date: headVals[1][2] || "",
          t8n: headVals[1][4] || ""
        };

        // Sayfayı tara: "MOTOR SICAK KISIM KONTROLÜ" yazan satırı bul
        var motorSicakRow = 30;
        var maxScan = Math.min(targetSheet.getLastRow(), 50);
        if (maxScan >= 6) {
          var scanVals = targetSheet.getRange(1, 1, maxScan, 2).getDisplayValues();
          for (var r = 0; r < scanVals.length; r++) {
            var txt = (scanVals[r][0] + " " + scanVals[r][1]).toLocaleUpperCase("tr-TR");
            if (txt.indexOf("MOTOR SICAK KISIM") !== -1) {
              motorSicakRow = r + 1;
              break;
            }
          }
        }

        // MOTOR SICAK KISIM KONTROLÜ'nün hemen altındaki satırı tara (O.T satırı)
        var lastShowRow = motorSicakRow;
        var maxCheckOT = Math.min(targetSheet.getLastRow(), motorSicakRow + 5);
        if (maxCheckOT > motorSicakRow) {
          var postVals = targetSheet.getRange(motorSicakRow + 1, 1, maxCheckOT - motorSicakRow, 6).getDisplayValues();
          for (var p = 0; p < postVals.length; p++) {
            var pColE = String(postVals[p][4] || "").trim().toUpperCase();
            var pColB = String(postVals[p][1] || "").trim().toUpperCase();
            if (pColE.indexOf("O.T") !== -1 || pColE === "OT" || pColB.indexOf("O.T") !== -1 || p === 0) {
              lastShowRow = motorSicakRow + 1 + p;
              break;
            }
          }
        }
        if (lastShowRow === motorSicakRow && targetSheet.getLastRow() > motorSicakRow) {
          lastShowRow = motorSicakRow + 1;
        }

        // Sadece A4'ten lastShowRow'a kadar (O.T satırı dahil) olan verileri ve formülleri oku
        var numRowsToRead = (lastShowRow - 4 + 1);
        var dataRange = targetSheet.getRange(4, 1, numRowsToRead, 6);
        var dataValues = dataRange.getDisplayValues();
        var dataFormulas = dataRange.getFormulas();

        return jsonSuccess({
          sheetName: targetSheet.getName(),
          headerInfo: headerInfo,
          data: dataValues,
          formulas: dataFormulas,
          motorSicakRowIndex: motorSicakRow,
          lastShowRowIndex: lastShowRow
        });
      } catch (err) {
        return jsonError("Bakım takip verileri okunurken hata: " + err.toString());
      }
    }

    // 🟡 AT-802 BAKIM TAKİP VERİSİ GÜNCELLEME (F SÜTUNUNA SOLA SÜTUN EKLEME)
    if (action === "insertAT802BakimTakipColumn" || action === "updateAT802BakimTakip") {
      var kNo = String(params.kuyrukNo || "").trim();
      var digits = kNo.replace(/\D/g, "");
      var cleanKNo = kNo.replace(/[-\s]/g, "").toUpperCase();
      var inputs = params.inputs || {};
      var changedRows = params.changedRows || [];
      var updatedFormulas = params.updatedFormulas || {};

      var targetSheet = null;
      var allSheets = ss.getSheets();
      for (var s = 0; s < allSheets.length; s++) {
        var sName = allSheets[s].getName().trim();
        var sNameNorm = sName.replace(/[\s\.-]/g, "").toLocaleUpperCase("tr-TR");
        if (digits && sNameNorm.indexOf(digits) !== -1 && (sNameNorm.indexOf("BAKIM") !== -1 || sNameNorm.indexOf("TAKIP") !== -1)) {
          targetSheet = allSheets[s];
          break;
        }
      }
      if (!targetSheet && digits) {
        for (var s = 0; s < allSheets.length; s++) {
          var sNameNorm = allSheets[s].getName().replace(/[\s\.-]/g, "").toLocaleUpperCase("tr-TR");
          if (sNameNorm.indexOf(digits) !== -1) {
            targetSheet = allSheets[s];
            break;
          }
        }
      }
      if (!targetSheet) {
        for (var s = 0; s < allSheets.length; s++) {
          var sNameNorm = allSheets[s].getName().replace(/[\s\.-]/g, "").toLocaleUpperCase("tr-TR");
          if (sNameNorm.indexOf(cleanKNo) !== -1) {
            targetSheet = allSheets[s];
            break;
          }
        }
      }

      if (!targetSheet) {
        return jsonError("Sayfa bulunamadı: " + kNo + " Bakım Takip");
      }

      try {
        // "MOTOR SICAK KISIM KONTROLÜ" ve "O.T" satırlarını dinamik tespit et
        var motorSicakRow = 30;
        var maxCheckRow = Math.min(targetSheet.getLastRow(), 50);
        if (maxCheckRow >= 6) {
          var scanRange = targetSheet.getRange(1, 1, maxCheckRow, 2).getDisplayValues();
          for (var sr = 0; sr < scanRange.length; sr++) {
            var rowText = (scanRange[sr][0] + " " + scanRange[sr][1]).toLocaleUpperCase("tr-TR");
            if (rowText.indexOf("MOTOR SICAK KISIM") !== -1) {
              motorSicakRow = sr + 1;
              break;
            }
          }
        }

        // O.T satırı: motorSicakRow'un hemen altındaki satır (örn: Satır 31)
        var endInputRow = motorSicakRow + 1;
        var maxCheckOT = Math.min(targetSheet.getLastRow(), motorSicakRow + 5);
        if (maxCheckOT > motorSicakRow) {
          var postVals = targetSheet.getRange(motorSicakRow + 1, 1, maxCheckOT - motorSicakRow, 6).getDisplayValues();
          for (var p = 0; p < postVals.length; p++) {
            var pColE = String(postVals[p][4] || "").trim().toUpperCase();
            var pColB = String(postVals[p][1] || "").trim().toUpperCase();
            if (pColE.indexOf("O.T") !== -1 || pColE === "OT" || pColB.indexOf("O.T") !== -1) {
              endInputRow = motorSicakRow + 1 + p;
              break;
            }
          }
        }

        var totalCopyRows = Math.max(endInputRow + 2, 36);

        // Sütun eklemeden önce mevcut formülleri oku (C sütunu TSN formülleri için)
        var preFormulas = targetSheet.getRange(1, 1, totalCopyRows, 6).getFormulas();

        // 1. F sütununun soluna (6. sütun) yeni sütun ekle
        targetSheet.insertColumnBefore(6);

        // 2. Formatları koru: Yeni F sütununa eski F (şimdi G olan, index 7) sütununun format ve stillerini kopyala
        var sourceRange = targetSheet.getRange(1, 7, totalCopyRows, 1);
        var destRange = targetSheet.getRange(1, 6, totalCopyRows, 1);
        sourceRange.copyTo(destRange, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);

        // KRİTİK DÜZELTME: PASTE_FORMAT önceki F (şimdi G) sütunundaki eski yeşil dolguları (#bbf7d0) yeni F sütununa taşır!
        // Değişmeyen satırların iki kez boyanmasını önlemek için 6..endInputRow aralığının dolgusunu baştan sıfırla.
        if (endInputRow >= 6) {
          targetSheet.getRange(6, 6, endInputRow - 6 + 1, 1).setBackground(null);
        }

        // 3. Sütun genişliğini ayarla
        var oldColWidth = targetSheet.getColumnWidth(7);
        if (oldColWidth > 0) {
          targetSheet.setColumnWidth(6, oldColWidth);
        }

        // 4. Eski sütundaki (G sütunu, index 7) ham değerleri, görünen metinleri ve formülleri oku
        var sheetTz = ss.getSpreadsheetTimeZone() || "Europe/Istanbul";
        var oldRawVals = targetSheet.getRange(1, 7, totalCopyRows, 1).getValues();
        var oldDisplayVals = targetSheet.getRange(1, 7, totalCopyRows, 1).getDisplayValues();
        var oldFormulas = targetSheet.getRange(1, 7, totalCopyRows, 1).getFormulas();

        function parseBakimDateHelper(val) {
          if (val === undefined || val === null || val === "") return null;
          if (val instanceof Date && !isNaN(val.getTime())) {
            var iso = Utilities.formatDate(val, sheetTz, "yyyy-MM-dd");
            var pts = iso.split("-");
            return { y: parseInt(pts[0], 10), m: parseInt(pts[1], 10), d: parseInt(pts[2], 10), ymd: iso };
          }
          if (typeof val === "number" && val > 30000 && val < 70000) {
            var dt = new Date((val - 25569) * 86400 * 1000);
            var yS = dt.getUTCFullYear();
            var mS = dt.getUTCMonth() + 1;
            var dS = dt.getUTCDate();
            return {
              y: yS, m: mS, d: dS,
              ymd: yS + "-" + ("0" + mS).slice(-2) + "-" + ("0" + dS).slice(-2)
            };
          }
          var s = String(val).trim();
          if (!s || s === "-" || s.indexOf(":") !== -1) return null;

          // ISO (2026-11-18 veya 2026-11-18T...)
          if (/^\d{4}-\d{1,2}-\d{1,2}/.test(s)) {
            var isoPart = s.split("T")[0].split("-");
            var yI = parseInt(isoPart[0], 10), mI = parseInt(isoPart[1], 10), dI = parseInt(isoPart[2], 10);
            if (yI >= 1900 && mI >= 1 && mI <= 12 && dI >= 1 && dI <= 31) {
              return { y: yI, m: mI, d: dI, ymd: yI + "-" + ("0" + mI).slice(-2) + "-" + ("0" + dI).slice(-2) };
            }
          }

          // 3 parçalı tarih (./-) — "082/26" gibi 2 parçalı O.T kodları tarih sayılmaz
          var match = s.match(/^(\d{1,4})([\/\.\-])(\d{1,4})\2(\d{2,4})$/);
          if (!match) return null;

          var p1 = parseInt(match[1], 10);
          var sep = match[2];
          var p2 = parseInt(match[3], 10);
          var p3 = parseInt(match[4], 10);
          if (p3 < 100) p3 += 2000;

          var day = p1, month = p2, year = p3;
          if (p1 > 1000) {
            year = p1; month = p2; day = p3;
          } else if (sep === ".") {
            if (p2 > 12 && p1 <= 12) { month = p1; day = p2; }
            else { day = p1; month = p2; }
          } else if (sep === "/") {
            if (p1 > 12) { day = p1; month = p2; }
            else if (p2 > 12) { month = p1; day = p2; }
            else { month = p1; day = p2; } // US e-tablo M/D/YYYY standardı
          } else {
            if (p1 > 12) { day = p1; month = p2; }
            else { month = p1; day = p2; }
          }

          if (day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 1900) {
            return {
              y: year, m: month, d: day,
              ymd: year + "-" + ("0" + month).slice(-2) + "-" + ("0" + day).slice(-2)
            };
          }
          return null;
        }

        function areBakimValuesEquivalent(valNew, oldDisp, oldRaw) {
          if (valNew === undefined || valNew === null || String(valNew).trim() === "") return true;
          var newStr = String(valNew).trim();
          var oldStr = String(oldDisp === undefined || oldDisp === null ? "" : oldDisp).trim();
          if (newStr === oldStr) return true;

          // Tarih denkliği kontrolü (örn: "17.09.2026" === "9/17/2026")
          var dNew = parseBakimDateHelper(valNew);
          var dOld = (oldRaw instanceof Date) ? parseBakimDateHelper(oldRaw) : (parseBakimDateHelper(oldStr) || parseBakimDateHelper(oldRaw));
          if (dNew && dOld) {
            return dNew.ymd === dOld.ymd;
          }

          // Saat:Dakika denkliği (örn: "0:00" === "00:00")
          var durA = newStr.match(/^(\d+):(\d{1,2})$/);
          var durB = oldStr.match(/^(\d+):(\d{1,2})$/);
          if (durA && durB) {
            return parseInt(durA[1], 10) === parseInt(durB[1], 10) && parseInt(durA[2], 10) === parseInt(durB[2], 10);
          }

          // Salt sayı denkliği
          if (newStr.indexOf("/") === -1 && newStr.indexOf("-") === -1 && newStr.indexOf(":") === -1 &&
              oldStr.indexOf("/") === -1 && oldStr.indexOf("-") === -1 && oldStr.indexOf(":") === -1) {
            var numRe = /^-?\d+([.,]\d+)?$/;
            if (numRe.test(newStr) && numRe.test(oldStr)) {
              return parseFloat(newStr.replace(",", ".")) === parseFloat(oldStr.replace(",", "."));
            }
          }

          return false;
        }

        // 5. Yeni F sütunu başlıkları ve Eski F sütunu başlığı (Before)
        targetSheet.getRange(1, 6).setValue(oldDisplayVals[0][0]);
        targetSheet.getRange(2, 6).setValue(oldDisplayVals[1][0]);
        targetSheet.getRange(3, 6).setValue(oldDisplayVals[2][0]);
        // Satır 4: Yeni F sütununda başlık "Last", sağa kayan eski F sütununda başlık "Before"!
        targetSheet.getRange(4, 6).setValue("Last");
        targetSheet.getRange(4, 7).setValue("Before");

        // F5: Tarih
        var f5Cell = targetSheet.getRange(5, 6);
        if (inputs["5"] !== undefined && inputs["5"] !== "") {
          var f5Date = parseBakimDateHelper(inputs["5"]);
          if (f5Date) {
            f5Cell.setValue(new Date(f5Date.y, f5Date.m - 1, f5Date.d));
          } else {
            f5Cell.setValue(inputs["5"]);
          }
        } else {
          f5Cell.setValue(oldRawVals[4] ? oldRawVals[4][0] : oldDisplayVals[4][0]);
        }
        if (String(f5Cell.getBackground() || "").toLowerCase() === "#bbf7d0") {
          f5Cell.setBackground(null);
        }

        // F6'dan endInputRow'a (O.T satırı dahil) kadar kullanıcı verilerini yaz.
        // KURAL: Bir önceki F sütununa (Before / G) göre gerçekten DEĞİŞEN satırlara yeşil dolgu (#bbf7d0) verilir;
        // değişmeyen satırların verisi birebir korunur ve ASLA yeşil dolgu yapılmaz.
        for (var r = 6; r <= endInputRow; r++) {
          var valToWrite = inputs[String(r)] !== undefined ? inputs[String(r)] : inputs[r];
          var oldCellVal = oldDisplayVals[r - 1] ? oldDisplayVals[r - 1][0] : "";
          var oldRawVal = oldRawVals[r - 1] ? oldRawVals[r - 1][0] : oldCellVal;
          var oldFormula = (oldFormulas[r - 1] && oldFormulas[r - 1][0]) ? oldFormulas[r - 1][0] : "";

          var isChanged = false;
          if (valToWrite !== undefined && valToWrite !== null && String(valToWrite).trim() !== "") {
            if (!areBakimValuesEquivalent(valToWrite, oldCellVal, oldRawVal)) {
              isChanged = true;
            }
          }

          var destCell = targetSheet.getRange(r, 6);
          if (isChanged) {
            var parsedNewDate = parseBakimDateHelper(valToWrite);
            if (parsedNewDate) {
              destCell.setValue(new Date(parsedNewDate.y, parsedNewDate.m - 1, parsedNewDate.d));
            } else {
              destCell.setValue(valToWrite);
            }
            destCell.setBackground("#bbf7d0"); // Yalnızca değişen satıra yeşil dolgu
          } else {
            // Değişmeyen satır: Eski F (Before / G) ham değerini veya formülünü koru, dolguyu temizle
            if (oldFormula) {
              targetSheet.getRange(r, 7).copyTo(destCell, SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
            } else {
              destCell.setValue(oldRawVal);
            }
            destCell.setBackground(null); // Değişmeyen satıra asla yeşil dolgu yok!
          }

          // Kural: Yalnızca motorSicakRow'a kadar olan (O.T hariç) ve verisi değişen satırlarda TSN (C sütunu) formülü güncellenir
          if (isChanged && r <= motorSicakRow) {
            var targetFormula = "";
            if (updatedFormulas && (updatedFormulas[String(r)] || updatedFormulas[r])) {
              targetFormula = updatedFormulas[String(r)] || updatedFormulas[r];
            } else {
              var prevFormula = (preFormulas[r - 1] && preFormulas[r - 1][2]) ? preFormulas[r - 1][2] : "";
              var secondComp = "D" + r;
              if (prevFormula && prevFormula.indexOf("+") !== -1) {
                var fParts = prevFormula.replace(/^=/, "").split("+");
                if (fParts.length >= 2) {
                  secondComp = fParts[1].trim();
                }
              }
              targetFormula = "=F" + r + "+" + secondComp;
            }

            if (targetFormula) {
              targetSheet.getRange(r, 3).setFormula(targetFormula);
            }
          }
        }

        // endInputRow'dan sonraki satırlar varsa (formül/not vb.), formülleri bozulmadan kopyalanır
        var totalRows = targetSheet.getLastRow();
        if (totalRows > endInputRow) {
          try {
            var diffRows = totalRows - endInputRow;
            var srcNotes = targetSheet.getRange(endInputRow + 1, 7, diffRows, 1);
            var dstNotes = targetSheet.getRange(endInputRow + 1, 6, diffRows, 1);
            srcNotes.copyTo(dstNotes, SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
          } catch (fErr) {
            for (var r = endInputRow + 1; r <= totalRows; r++) {
              if (oldDisplayVals[r - 1] && oldDisplayVals[r - 1][0] !== undefined) {
                targetSheet.getRange(r, 6).setValue(oldDisplayVals[r - 1][0]);
              }
            }
          }
        }

        SpreadsheetApp.flush();

        return jsonSuccess({
          message: "Yeni bakım takip sütunu başarıyla eklendi, başlıklar (Last/Before) ve yeşil dolgular ayarlandı."
        });
      } catch (err) {
        return jsonError("Bakım takip sütunu eklenirken hata: " + err.toString());
      }
    }

    // 🟠 GÜNCELLEME AKSİYONU
    if (action === "updateAircraftData") {
      var sheetName = params.sheetName || "";
      var sheet = findSheet(ss, sheetName) || ss.getSheets()[0];
      if (!sheet) return jsonError("Sayfa bulunamadı: " + sheetName);
      
      var kuyrukNo = String(params.kuyrukNo || "").trim();
      var updates = params.updates || {};
      var mapping = params.mapping || {};
      
      // AT-802 için teknik verileri "Genel" sayfasına yaz
      var isAT802 = params.aircraftType === 'AT-802' || (sheet.getName().toUpperCase().replace(/\./g, "").indexOf('GÜNLÜK DURUM') !== -1);
      
      var hasTechUpdates = updates.acTT !== undefined || 
                           updates.landings !== undefined || 
                           updates.starts !== undefined || 
                           updates.flights !== undefined || 
                           updates.propeller !== undefined || 
                           updates.frdsTest !== undefined || 
                           updates.motorCalisma !== undefined;

      if (isAT802 && hasTechUpdates) {
        var kNo = kuyrukNo;
        var match = kNo.match(/OR-\d+/i);
        if (match) {
          kNo = match[0].toUpperCase();
        }
        var techSheetName = kNo + " Genel";
        var techSheet = ss.getSheetByName(techSheetName);
        if (techSheet) {
          if (updates.acTT !== undefined) techSheet.getRange("B11").setValue(updates.acTT);
          if (updates.landings !== undefined) techSheet.getRange("E11").setValue(updates.landings);
          if (updates.starts !== undefined) techSheet.getRange("F15").setValue(updates.starts);
          if (updates.flights !== undefined) techSheet.getRange("H15").setValue(updates.flights);
          if (updates.propeller !== undefined) techSheet.getRange("B19").setValue(updates.propeller);
          
          var frdsCell = "M10";
          var motorCell = "J16";
          
          if (kNo === "OR-2023") { frdsCell = "L9"; motorCell = "J15"; }
          else if (kNo === "OR-2024") { frdsCell = "M7"; motorCell = "K13"; }
          else if (kNo === "OR-2025") { frdsCell = "L8"; motorCell = "J14"; }
          else if (kNo === "OR-2026") { frdsCell = "L8"; motorCell = "J14"; }
          else if (kNo === "OR-2027") { frdsCell = "N12"; motorCell = "K19"; }
          else if (kNo === "OR-2030") { frdsCell = "N11"; motorCell = "K17"; }
          else if (kNo === "OR-2031") { frdsCell = "N11"; motorCell = "K17"; }
          else if (kNo === "OR-2028") { frdsCell = "M8"; motorCell = "J14"; }
          else if (kNo === "OR-2037") { frdsCell = "M12"; motorCell = "J18"; }

          if (updates.frdsTest !== undefined) techSheet.getRange(frdsCell.split(':')[0]).setValue(updates.frdsTest);
          if (updates.motorCalisma !== undefined) {
            techSheet.getRange(motorCell.split(':')[0]).setValue(updates.motorCalisma);
          }
        }
      }
      
      // Ana sayfa için kuyruk numarasını bul
      var kuyrukNoRangeStr = mapping.kuyrukNo || "A3:A100";
      var range = sheet.getRange(kuyrukNoRangeStr);
      var displayValues = range.getDisplayValues();
      var rowIndex = -1;
      
      var startRowMatch = kuyrukNoRangeStr.match(/\d+/);
      var startRow = startRowMatch ? parseInt(startRowMatch[0]) : 3;
      
      var targetMatch = kuyrukNo.match(/OR-\d+/i);
      var targetClean = targetMatch ? targetMatch[0].toUpperCase() : kuyrukNo.toUpperCase();

      for (var i = 0; i < displayValues.length; i++) {
        var cellVal = String(displayValues[i][0] || "").trim();
        if (cellVal === "") continue;

        if (cellVal.toUpperCase() === kuyrukNo.toUpperCase()) {
          rowIndex = i + startRow;
          break;
        }
        
        // Fallback: Eğer tam eşleşme yoksa OR-XXXX kısmına bak
        var cellMatch = cellVal.match(/OR-\d+/i);
        if (cellMatch && targetMatch && cellMatch[0].toUpperCase() === targetMatch[0].toUpperCase()) {
          rowIndex = i + startRow;
          break;
        }
      }
      
      if (rowIndex === -1) {
        // Eğer hala bulunamadıysa tüm sayfada ara (Daha geniş kapsamlı)
        var fullSearchRange = sheet.getRange("A1:E100").getDisplayValues();
        for (var r = 0; r < fullSearchRange.length; r++) {
          for (var c = 0; c < fullSearchRange[r].length; c++) {
            var val = String(fullSearchRange[r][c] || "").trim();
            if (val === "") continue;
            
            if (val.toUpperCase() === kuyrukNo.toUpperCase()) {
              rowIndex = r + 1;
              break;
            }
            
            var m = val.match(/OR-\d+/i);
            if (m && targetMatch && m[0].toUpperCase() === targetMatch[0].toUpperCase()) {
              rowIndex = r + 1;
              break;
            }
          }
          if (rowIndex !== -1) break;
        }
      }

      if (rowIndex === -1) {
        var msg = "Kuyruk numarası (" + kuyrukNo + ") ana listede (" + sheet.getName() + ") bulunamadı.";
        if (hasTechUpdates) return jsonSuccess("Teknik veriler güncellendi ancak " + msg);
        return jsonError(msg + " (Aranan Aralık: " + (mapping.kuyrukNo || "A3:A100") + ")");
      }
      
    // Güncellemeleri uygula (Ana sayfa)
    var updatedCount = 0;
    var updatedFields = [];
    Object.keys(updates).forEach(function(key) {
      if (mapping[key]) {
        var val = updates[key];
        
        // AÇIKLAMA alanı özel kontrolü: Eğer açıkça boş gönderilmişse, hücreyi temizle
        if (key === 'aciklama' && (val === "" || val === null || val === undefined)) {
            val = "";
        } else if (val === undefined || val === null) {
            // Diğer alanlar için undefined/null ise atla
            return;
        }

        var colLetter = mapping[key].split(':')[0].replace(/[0-9]/g, ''); 
        var cellAddress = colLetter + rowIndex;
        try {
          sheet.getRange(cellAddress).setValue(val);
          updatedFields.push(key + " (" + cellAddress + ")");
          updatedCount++;
        } catch (e) {
          updatedFields.push(key + " (HATA: " + e.toString() + ")");
        }
      }
    });
    
    // Değişikliklerin kaydedildiğinden emin ol
    SpreadsheetApp.flush();

    // GERÇEK ZAMANLI LOGLAMA (Kullanıcı İsteği)
    try {
      var logSsId = "1Fw-l_O3vW45_TZs9GPQ19dt_NF0LagyWez4mVBvu6Bg";
      var logSs = SpreadsheetApp.openById(logSsId);
      
      // Güncel veriyi tekrar oku (tüm satırı)
      var rowValues = sheet.getRange(rowIndex, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
      var rowRawValues = sheet.getRange(rowIndex, 1, 1, sheet.getLastColumn()).getValues()[0];
      
      // Mapping'den kolon harflerini index'e çevir
      var getColIdx = function(mapStr) {
        if (!mapStr) return -1;
        var letter = mapStr.split(':')[0].replace(/[0-9]/g, '');
        var column = 0;
        for (var i = 0; i < letter.length; i++) {
          column += (letter.charCodeAt(i) - 64) * Math.pow(26, letter.length - i - 1);
        }
        return column - 1;
      };

      var computedFaydali = rowValues[getColIdx(mapping.faydaliSaat)] || "";
      if (isAT802) {
        var atHeadersLog = resolveAT802HeadersGS(sheet);
        var minAtFaydali = computeAT802MinFaydaliGS(rowValues, rowRawValues, atHeadersLog.fHourCols);
        if (minAtFaydali !== null) computedFaydali = minAtFaydali;
      }

      var aircraft = {
        kuyrukNo: rowValues[getColIdx(mapping.kuyrukNo)] || kuyrukNo,
        tip: params.aircraftType || "",
        durum: rowValues[getColIdx(mapping.durum)] || "",
        durumAyrintisi: rowValues[getColIdx(mapping.durumAyrintisi)] || "",
        aciklama: rowValues[getColIdx(mapping.aciklama)] || "",
        konum: rowValues[getColIdx(mapping.konum)] || "",
        govdeUcusSaati: rowValues[getColIdx(mapping.govdeUcusSaati)] || "",
        faydaliSaat: computedFaydali,
        assignedCode: updates.assignedCode || updates.analizKodu // Honor manual override from caller if present
      };
      
      if (!aircraft.assignedCode) {
        aircraft.assignedCode = analyzeStatusGS(aircraft);
      }
      saveLogsToSheets(logSs, [aircraft]);
    } catch (logErr) {
      console.error("Real-time logging error: " + logErr.toString());
    }
    
    return jsonSuccess("Veriler başarıyla güncellendi. (Sayfa: " + sheet.getName() + ", Satır: " + rowIndex + ", Alan: " + updatedCount + ")");
  }
    
    return jsonError("Bilinmeyen işlem: " + action);
  } catch (err) {
    return jsonError(err.toString());
  }
}

function jsonError(msg) { return ContentService.createTextOutput(JSON.stringify({status: 'error', success: false, error: msg})).setMimeType(ContentService.MimeType.JSON); }
function jsonSuccess(data) { return ContentService.createTextOutput(JSON.stringify({status: 'success', success: true, data: data})).setMimeType(ContentService.MimeType.JSON); }

function getFirstNonEmpty(sheet, rangeStr) {
  try {
    // If it's a single cell, just get its display value
    if (!rangeStr.includes(':')) {
      var val = sheet.getRange(rangeStr).getValue();
      if (val instanceof Date) {
        return Utilities.formatDate(val, Session.getScriptTimeZone(), "yyyy-MM-dd");
      }
      var displayVal = sheet.getRange(rangeStr).getDisplayValue();
      return displayVal ? displayVal.toString().trim() : "";
    }
    
    // If it's a range, iterate through it
    var values = sheet.getRange(rangeStr).getValues();
    var displayValues = sheet.getRange(rangeStr).getDisplayValues();
    for (var r = 0; r < values.length; r++) {
      for (var c = 0; c < values[r].length; c++) {
        if (values[r][c] !== "" && values[r][c] !== null && values[r][c] !== undefined) {
          if (values[r][c] instanceof Date) {
            return Utilities.formatDate(values[r][c], Session.getScriptTimeZone(), "yyyy-MM-dd");
          }
          if (displayValues[r][c] && displayValues[r][c].toString().trim() !== "") {
            return displayValues[r][c].toString().trim();
          }
        }
      }
    }
  } catch(e) {}
  return "";
}

function findSheet(ss, name) {
  if (!name) return null;
  var sheets = ss.getSheets();
  var target = name.toUpperCase().replace(/\./g, "").trim();
  
  // 1. Tam eşleşme ara
  for (var i = 0; i < sheets.length; i++) {
    var sName = sheets[i].getName().toUpperCase().replace(/\./g, "").trim();
    if (sName === target) return sheets[i];
  }
  
  // 2. Kısmi eşleşme ara (Eğer tam eşleşme yoksa)
  for (var i = 0; i < sheets.length; i++) {
    var sName = sheets[i].getName().toUpperCase().replace(/\./g, "").trim();
    if (sName.indexOf(target) !== -1 || target.indexOf(sName) !== -1) return sheets[i];
  }
  
  return null;
}
function sendDailyReports() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var mailSheet = findSheet(ss, "mail log");
  if (!mailSheet) return;
  
  var data = mailSheet.getDataRange().getDisplayValues();
  var headers = data[0].map(function(h) { return String(h).trim(); });
  
  var now = new Date();
  // Bugünün tarihi: "13.04.2026" formatında
  var todayStr = Utilities.formatDate(now, Session.getScriptTimeZone(), "dd.MM.yyyy");
  var currentDay = ["PAZAR", "PAZARTESİ", "SALI", "ÇARŞAMBA", "PERŞEMBE", "CUMA", "CUMARTESİ"][now.getDay()];
  var currentTime = Utilities.formatDate(now, Session.getScriptTimeZone(), "HH:mm");
  
  // Sütunların yerini başlığa göre bulalım
  var colLastSent = headers.indexOf("SON GÖNDERİM");

  if (colLastSent === -1) {
    // Eğer başlık bulunamazsa manuel olarak 8. sütunu (H) kullanması için güvenlik önlemi
    colLastSent = 7; 
  }

  for (var i = 1; i < data.length; i++) {
    var recipient = {};
    for (var j = 0; j < headers.length; j++) {
      recipient[headers[j]] = data[i][j];
    }
    
    // --- 1. KİLİT MEKANİZMASI ---
    // Bugün zaten gönderilmişse bu personeli doğrudan atla
    var lastSentValue = data[i][colLastSent] ? String(data[i][colLastSent]).trim() : "";
    if (lastSentValue === todayStr) continue;

    if (recipient["MAİL GÖNDERME TÜRÜ"] === "OTOMATİK") {
      var days = recipient["GÜN SEÇENEĞİ"].toUpperCase();
      var targetTime = recipient["SAAT"];
      
      var isRightDay = false;
      if (days.includes("HER GÜN")) isRightDay = true;
      else if (days.includes(currentDay)) isRightDay = true;
      
      if (isRightDay && targetTime) {
        var diff = timeToMinutes(currentTime) - timeToMinutes(targetTime);
        
        // --- 2. ZAMAN KONTROLÜ ---
        // diff >= 0: Saat tam geldiyse veya geçtiyse (Erken atmayı önler)
        // diff <= 10: Belirlenen saatin üzerinden en fazla 10 dk geçtiyse (Tetikleyici kaçırmasın diye)
        if (diff >= 0 && diff <= 10) { 
          sendReportEmail(recipient);
          
          // --- 3. DAMGALAMA ---
          // Mail başarıyla gittikten sonra hücreye bugünün tarihini yazıyoruz
          mailSheet.getRange(i + 1, colLastSent + 1).setValue("'" + todayStr);

          // --- 4. SAATİ 1 DAKİKA İLERİ AT / PAZARI PAZARTESİYE BAĞLAYAN GECE SIFIRLA ---
          var colTime = headers.indexOf("SAAT");
          if (colTime === -1) colTime = 4;

          var timeCell = mailSheet.getRange(i + 1, colTime + 1);
          var cellNote = timeCell.getNote() || "";
          var baseTime = "";
          if (cellNote && cellNote.indexOf("BASE:") !== -1) {
            baseTime = cellNote.replace("BASE:", "").trim();
          } else {
            baseTime = String(targetTime).trim();
            timeCell.setNote("BASE:" + baseTime);
          }

          // now.getDay() === 0 -> Pazar günüdür. Pazar günü maili atıldıktan sonra,
          // pazarı pazartesiye bağlayan gece için saat orijinal taban saate (örn: 06:30) geri döner!
          // Diğer günlerde (Pazartesi-Cumartesi) her gün saat 1 dakika ileri atar (örn: 06:30 -> 06:31 -> 06:32 ...)
          var nextTimeStr = "";
          if (now.getDay() === 0) {
            nextTimeStr = baseTime;
          } else {
            var curMin = timeToMinutes(targetTime);
            var nextMin = (curMin + 1) % (24 * 60);
            var nHour = Math.floor(nextMin / 60);
            var nMin = nextMin % 60;
            nextTimeStr = (nHour < 10 ? "0" + nHour : "" + nHour) + ":" + (nMin < 10 ? "0" + nMin : "" + nMin);
          }

          timeCell.setNumberFormat("@");
          timeCell.setValue(nextTimeStr);
          
          // Sayfayı anlık olarak zorla güncelle (Flush), mükerrerliği %100 engeller
          SpreadsheetApp.flush();
        }
      }
    }
  }
}

function timeToMinutes(timeStr) {
  var parts = timeStr.split(':');
  return parseInt(parts[0]) * 60 + parseInt(parts[1]);
}

function normalizeMailReportStrGS_(str) {
  return String(str || "")
    .trim()
    .replace(/İ/g, "I")
    .replace(/ı/g, "I")
    .replace(/i/g, "I")
    .replace(/Ğ/g, "G")
    .replace(/ğ/g, "G")
    .replace(/Ü/g, "U")
    .replace(/ü/g, "U")
    .replace(/Ş/g, "S")
    .replace(/ş/g, "S")
    .replace(/Ö/g, "O")
    .replace(/ö/g, "O")
    .replace(/Ç/g, "C")
    .replace(/ç/g, "C")
    .toUpperCase();
}

function isValidXlsxBlobGS_(blob, response) {
  try {
    if (!blob) return false;
    var bytes = blob.getBytes();
    if (!bytes || bytes.length < 100) return false;
    if (bytes[0] !== 80 || bytes[1] !== 75) return false;
    if (response && response.getHeaders) {
      var headers = response.getHeaders();
      var ct = String(headers["Content-Type"] || headers["content-type"] || "").toLowerCase();
      if (ct.indexOf("text/html") !== -1) return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}

function exportSpreadsheetAsXlsxBlobGS_(fileId, filename) {
  var token = ScriptApp.getOAuthToken();
  var urls = [
    "https://docs.google.com/spreadsheets/d/" + fileId + "/export?format=xlsx",
    "https://www.googleapis.com/drive/v3/files/" + fileId + "/export?mimeType=application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  ];

  for (var u = 0; u < urls.length; u++) {
    for (var attempt = 1; attempt <= 3; attempt++) {
      try {
        var response = UrlFetchApp.fetch(urls[u], {
          headers: { Authorization: "Bearer " + token },
          muteHttpExceptions: true
        });
        var code = response.getResponseCode();
        if (code === 200) {
          var blob = response.getBlob();
          if (isValidXlsxBlobGS_(blob, response)) {
            return blob.setName(filename);
          }
          console.error("Invalid XLSX payload from URL " + urls[u] + " for " + filename);
        } else {
          console.error("Export attempt " + attempt + " failed (" + code + ") for " + filename);
        }
      } catch (err) {
        console.error("Export fetch exception attempt " + attempt + " for " + filename + ": " + err.toString());
      }
      if (attempt < 3) Utilities.sleep(600 * attempt);
    }
  }

  try {
    if (typeof Drive !== "undefined" && Drive.Files && Drive.Files.export) {
      var driveBlob = Drive.Files.export(fileId, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      if (isValidXlsxBlobGS_(driveBlob, null)) {
        return driveBlob.setName(filename);
      }
    }
  } catch (driveErr) {
    console.error("Drive.Files.export fallback failed for " + filename + ": " + driveErr.toString());
  }

  return null;
}

function sendReportEmail(recipient, customAttachments, ss) {
  var attachments = [];
  if (Array.isArray(customAttachments)) {
    for (var i = 0; i < customAttachments.length; i++) {
      var att = customAttachments[i];
      if (att && att.data) {
        try {
          if (typeof att.getBytes === 'function') {
            attachments.push(att);
          } else {
            var decodedData = Utilities.base64Decode(att.data);
            var blob = Utilities.newBlob(decodedData, att.mimeType || 'application/octet-stream', att.name || 'attachment');
            attachments.push(blob);
          }
        } catch (e) {
          console.error("Error parsing custom attachment: " + e.toString());
        }
      } else if (att) {
        attachments.push(att);
      }
    }
  }
  var logSsId = "1Fw-l_O3vW45_TZs9GPQ19dt_NF0LagyWez4mVBvu6Bg";
  var selectedReports = String(recipient["GÖNDERİLECEK MAİLİN EKİ"] || "").trim();
  var targetEmail = String(recipient["PERSONEL MAİL ADRESİ"] || "").trim();

  if (!targetEmail) {
    console.error("Target email not found in recipient.");
    return { sent: false, attachmentCount: 0, attachmentNames: [], error: "Alıcı e-posta adresi bulunamadı." };
  }

  var normReports = normalizeMailReportStrGS_(selectedReports);
  console.log("Sending email to: " + targetEmail + " | Reports: " + normReports);

  var wantsOnline = normReports.indexOf("ONLINE") !== -1 || normReports.indexOf("HAVA ARACI EXCELI") !== -1;
  var wantsEnvanter = (normReports.indexOf("ENVANTER") !== -1 && (normReports.indexOf("RAPOR") !== -1 || normReports.indexOf("DURUM") !== -1)) || wantsOnline;
  var wantsFaaliyet = normReports.indexOf("FAALIYET") !== -1 || normReports.indexOf("CIZELGE") !== -1;

  // 1. ENVANTER RAPORU (ENVANTER seçiliyse veya HAVA ARACI EXCELİ (ONLİNE) seçiliyse durum raporu dahil eklenir)
  if (wantsEnvanter) {
    var envBlob = generateFormattedEnvanterExcel(logSsId);
    if (envBlob) {
      attachments.push(envBlob);
    } else {
      console.error("Envanter blob could not be generated.");
    }
  }

  // 2. FAALİYET ÇİZELGESİ
  if (wantsFaaliyet) {
    var faalBlob = generateFormattedFaaliyetExcel(logSsId);
    if (faalBlob) {
      attachments.push(faalBlob);
    } else {
      console.error("Faaliyet blob could not be generated.");
    }
  }
  
  // 3. ONLINE EXCEL DOSYALARI
  if (wantsOnline) {
    var platformConfigs = [
      { name: "Bell-429", id: "1D83TF8K1QG30kBv2sCqnPCMYsdSbaJfcsw-E3S5A9VQ", sheet: null },
      { name: "AT-802", id: "1vyGHaD5k1H11Fokl5wUKB0fadJGmOugjbd42zLdtDz4", sheet: "GÜNLÜK DURUM" },
      { name: "T-70", id: "10Zsl_8A-7zx0lI-qCj5YDvVxMJlJsWI0TY7vetnkpsw", sheet: null },
      { name: "B-360", id: "1KB2pplUH4H9CYlkHjkkC2uQfSCHy1G5rXSFzraKTLk0", sheet: null },
      { name: "C-650", id: "1hlNZdkyBzVsj_zf-ES_CNfear0Ju80qAx6S1R-GKSyE", sheet: null }
    ];
    
    for (var pIdx = 0; pIdx < platformConfigs.length; pIdx++) {
      var config = platformConfigs[pIdx];
      try {
        var pBlob = getSheetAsExcel(config.id, config.name + "_Online_Excel.xlsx", config.sheet);
        if (pBlob) attachments.push(pBlob);
        if (pIdx < platformConfigs.length - 1) Utilities.sleep(300);
      } catch (e) {
        console.error("Error attaching " + config.name + ": " + e.toString());
      }
    }
  }
  
  console.log("Total attachments to send: " + attachments.length);
  
  if (attachments.length === 0) {
    console.error("No attachments to send for: " + targetEmail + ". Skipping email.");
    return { sent: false, attachmentCount: 0, attachmentNames: [], error: "Seçili raporlar için eklenecek dosya oluşturulamadı." };
  }
  
  var body = "Hava Araçları Bakım ve Teknik Şube Müdürlüğü tarafından otomatik olarak hazırlanan \"Günlük Hava Aracı Operasyonel Durum Raporu\" Ek'te bilgilerinize sunulmuştur.\n\n" +
             "Aşağıdaki linki tarayıcınıza kopyalayarak anlık güncel durum raporunu canlı olarak takip edebilirsiniz:\n\n" +
             "filodurumlar-bakimsube.netlify.app\n\n" +
             "İyi çalışmalar dileriz.";

  var htmlBody = "<div style='font-family: sans-serif; font-size: 14px; line-height: 1.6; color: #333;'>" +
                 "<p>Hava Araçları Bakım ve Teknik Şube Müdürlüğü tarafından otomatik olarak hazırlanan <strong>&quot;Günlük Hava Aracı Operasyonel Durum Raporu&quot;</strong> Ek'te bilgilerinize sunulmuştur.</p>" +
                 "<p>Aşağıdaki linki tarayıcınıza kopyalayarak anlık güncel durum raporunu canlı olarak takip edebilirsiniz:</p>" +
                 "<p><strong>filodurumlar-bakimsube<b>.</b>netlify<b>.</b>app</strong></p>" +
                 "<p>İyi çalışmalar dileriz.</p>" +
                 "</div>";

  MailApp.sendEmail({
    to: targetEmail,
    subject: "OGM Hava Aracı Durum Raporu - " + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd.MM.yyyy"),
    body: body,
    htmlBody: htmlBody,
    attachments: attachments
  });

  var attachmentNames = attachments.map(function(a) {
    return (a && typeof a.getName === "function") ? a.getName() : "attachment";
  });
  return { sent: true, attachmentCount: attachments.length, attachmentNames: attachmentNames };
}

function getSheetAsExcel(ssId, name, sheetName) {
  var tempFile = null;
  var tempSs = null;
  try {
    var ss = SpreadsheetApp.openById(ssId);
    var sheets = ss.getSheets();
    var hasLogSheets = sheets.some(function (s) {
      var n = s.getName().toUpperCase();
      return (
        n.includes("ENVANTER LOG") ||
        n.includes("FAALİYET LOG") ||
        n.includes("FAALIYET LOG") ||
        n.includes("SAATLİK FAALİYET GÜNLÜĞÜ") ||
        n.includes("SAATLIK FAALIYET GUNLUGU") ||
        n.includes("LOG KAYITLARI") ||
        n.includes("LOG")
      );
    });

    var targetSsId = ssId;
    if (hasLogSheets) {
      try {
        var originalFile = DriveApp.getFileById(ssId);
        tempFile = originalFile.makeCopy("TEMP_EXPORT_" + name);
        targetSsId = tempFile.getId();
        var filteredSs = SpreadsheetApp.openById(targetSsId);
        filteredSs.getSheets().forEach(function (s) {
          var n = s.getName().toUpperCase();
          if (
            n.includes("ENVANTER LOG") ||
            n.includes("FAALİYET LOG") ||
            n.includes("FAALIYET LOG") ||
            n.includes("SAATLİK FAALİYET GÜNLÜĞÜ") ||
            n.includes("SAATLIK FAALIYET GUNLUGU") ||
            n.includes("LOG KAYITLARI") ||
            n.includes("LOG")
          ) {
            if (filteredSs.getSheets().length > 1) {
              filteredSs.deleteSheet(s);
            }
          }
        });
        SpreadsheetApp.flush();
      } catch (copyErr) {
        console.error("Error creating filtered copy for " + name + ": " + copyErr.toString());
        targetSsId = ssId;
      }
    }

    var blob = exportSpreadsheetAsXlsxBlobGS_(targetSsId, name);
    if (blob) return blob;

    if (targetSsId !== ssId) {
      blob = exportSpreadsheetAsXlsxBlobGS_(ssId, name);
      if (blob) return blob;
    }

    var sourceSheet = sheetName ? ss.getSheetByName(sheetName) : ss.getSheets()[0];
    if (sourceSheet) {
      tempSs = SpreadsheetApp.create("Temp_Export_" + name);
      var copiedSheet = sourceSheet.copyTo(tempSs);
      copiedSheet.setName(sourceSheet.getName());
      var defaultSheet = tempSs.getSheets()[0];
      if (defaultSheet && tempSs.getSheets().length > 1) {
        tempSs.deleteSheet(defaultSheet);
      }
      SpreadsheetApp.flush();
      blob = exportSpreadsheetAsXlsxBlobGS_(tempSs.getId(), name);
      if (blob) return blob;
    }

    return null;
  } catch (e) {
    console.error("Exception in getSheetAsExcel for " + ssId + " (" + name + "): " + e.toString());
    return null;
  } finally {
    if (tempFile) {
      try { tempFile.setTrashed(true); } catch (ignore) {}
    }
    if (tempSs) {
      try { DriveApp.getFileById(tempSs.getId()).setTrashed(true); } catch (ignore2) {}
    }
  }
}

/**
 * Gece yarısı otomatik loglama yapan fonksiyon.
 * Bu fonksiyonun her gece 00:00 - 01:00 arasında çalışacak şekilde tetiklenmesi gerekir.
 */
function resetWeeklyMailTimesIfMonday(ss) {
  try {
    var now = new Date();
    // 1 = Pazartesi (Pazarı Pazartesiye bağlayan gece garanti kontrolü)
    if (now.getDay() === 1) {
      var mailSheet = findSheet(ss, "mail log");
      if (!mailSheet) return;
      var data = mailSheet.getDataRange().getDisplayValues();
      var headers = data[0].map(function(h) { return String(h).trim(); });
      var colTime = headers.indexOf("SAAT");
      if (colTime === -1) colTime = 4;

      for (var r = 1; r < data.length; r++) {
        var timeCell = mailSheet.getRange(r + 1, colTime + 1);
        var note = timeCell.getNote() || "";
        if (note && note.indexOf("BASE:") !== -1) {
          var baseTime = note.replace("BASE:", "").trim();
          if (baseTime && String(data[r][colTime]).trim() !== baseTime) {
            timeCell.setNumberFormat("@");
            timeCell.setValue(baseTime);
          }
        }
      }
      SpreadsheetApp.flush();
    }
  } catch (e) {
    console.error("resetWeeklyMailTimesIfMonday hatası: " + e.toString());
  }
}

function syncFleetToLogs() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  
  // Pazarı Pazartesiye bağlayan gece saatleri orijinal başlangıç saatine resetle
  resetWeeklyMailTimesIfMonday(ss);

  var platformConfigs = [
    { type: 'Bell-429', id: '1D83TF8K1QG30kBv2sCqnPCMYsdSbaJfcsw-E3S5A9VQ', range: 'A3:O8', map: {kNo:0, durum:12, detail:13, desc:14, loc:11, gHour:4, fHour:8} },
    { type: 'AT-802', id: '1vyGHaD5k1H11Fokl5wUKB0fadJGmOugjbd42zLdtDz4', sheet: 'GÜNLÜK DURUM', range: 'A3:AZ50' },
    { type: 'T-70', id: '10Zsl_8A-7zx0lI-qCj5YDvVxMJlJsWI0TY7vetnkpsw', range: 'A4:S6', map: {kNo:0, durum:16, detail:17, desc:18, loc:15, gHour:4, fHour:13} },
    { type: 'B-360', id: '1KB2pplUH4H9CYlkHjkkC2uQfSCHy1G5rXSFzraKTLk0', range: 'A3:P10', map: {kNo:0, durum:13, detail:14, desc:15, loc:12, gHour:4, fHour:8} },
    { type: 'C-650', id: '1hlNZdkyBzVsj_zf-ES_CNfear0Ju80qAx6S1R-GKSyE', range: 'A3:P10', map: {kNo:0, durum:13, detail:14, desc:15, loc:12, gHour:4, fHour:8} }
  ];

  var fleetData = [];

  platformConfigs.forEach(function(config) {
    try {
      var pSs = SpreadsheetApp.openById(config.id);
      var pSheet = config.sheet ? pSs.getSheetByName(config.sheet) : pSs.getSheets()[0];
      var values = pSheet.getRange(config.range).getDisplayValues();
      var rawValues = config.type === 'AT-802' ? pSheet.getRange(config.range).getValues() : null;
      var atHeaders = config.type === 'AT-802' ? resolveAT802HeadersGS(pSheet) : null;
      
      values.forEach(function(row, rIdx) {
        if (config.type === 'AT-802') {
          var kNo = row[atHeaders.kNo];
          if (kNo && kNo.trim() !== "") {
            var faydaliVal = computeAT802MinFaydaliGS(row, rawValues[rIdx], atHeaders.fHourCols);
            var item = {
              kuyrukNo: kNo,
              tip: config.type,
              durum: row[atHeaders.durum],
              durumAyrintisi: row[atHeaders.detail],
              aciklama: row[atHeaders.desc],
              konum: row[atHeaders.loc],
              govdeUcusSaati: row[atHeaders.gHour],
              faydaliSaat: faydaliVal !== null ? faydaliVal : ""
            };
            item.assignedCode = analyzeStatusGS(item);
            fleetData.push(item);
          }
          return;
        }

        var kNo = row[config.map.kNo];
        if (kNo && kNo.trim() !== "") {
          var item = {
            kuyrukNo: kNo,
            tip: config.type,
            durum: row[config.map.durum],
            durumAyrintisi: row[config.map.detail],
            aciklama: row[config.map.desc],
            konum: row[config.map.loc],
            govdeUcusSaati: row[config.map.gHour],
            faydaliSaat: row[config.map.fHour]
          };
          item.assignedCode = analyzeStatusGS(item);
          fleetData.push(item);
        }
      });
    } catch (e) {
      console.error("Error logging " + config.type + ": " + e.toString());
    }
  });

  if (fleetData.length > 0) {
    var logSsId = "1Fw-l_O3vW45_TZs9GPQ19dt_NF0LagyWez4mVBvu6Bg";
    var logSs = SpreadsheetApp.openById(logSsId);
    saveLogsToSheets(logSs, fleetData);
    console.log("Fleet logs synced successfully to central sheet. Total aircraft: " + fleetData.length);
  }
}

function analyzeStatusGS(item) {
  if (!item) return 'F';
  
  var toUpperTR = function(s) {
    if (!s) return "";
    return String(s).replace(/i/g, 'İ').replace(/ı/g, 'I').toUpperCase().trim();
  };
  
  var durumUpper = toUpperTR(item.durum);
  var detailUpper = toUpperTR(item.durumAyrintisi);
  var descUpper = toUpperTR(item.aciklama);
  
  // 1. KESİN DURUM KONTROLÜ (Eğer FAAL veya F ise diğerlerine bakmaya gerek yok - Karma hariç)
  if (durumUpper === 'FAAL' || durumUpper === 'F') {
     if (detailUpper.indexOf('KARMA') !== -1 || detailUpper.indexOf('HEM FAAL') !== -1 || descUpper.indexOf('KARMA') !== -1 || descUpper.indexOf('HEM FAAL') !== -1) {
       return 'K';
     }
     return 'F';
  }

  var normalizeTurkish = function(str) {
    return str
      .replace(/İ/g, "I")
      .replace(/ı/g, "I")
      .replace(/Ğ/g, "G")
      .replace(/ğ/g, "G")
      .replace(/Ü/g, "U")
      .replace(/ü/g, "U")
      .replace(/Ş/g, "S")
      .replace(/ş/g, "S")
      .replace(/Ö/g, "O")
      .replace(/ö/g, "O")
      .replace(/Ç/g, "C")
      .replace(/ç/g, "C");
  };

  var findCodeInText = function(t) {
    if (!t) return null;
    
    // Normalize string for matching: replace all Turkish accented letters
    var n = normalizeTurkish(t);

    // Exact Code Match (Highest Priority)
    var exactCodes = ['B', 'BB', 'TBU', 'KM', 'A', 'PB', 'ÖB', 'OB', 'KK', 'X', 'TB'];
    if (exactCodes.indexOf(t) !== -1) return t === 'OB' ? 'ÖB' : t;

    // Keyword Match - Use Normalized version 'n' for better matching
    // BAKIM prefix check runs before TEKNİK BÜLTEN / TEST so "BAKIM ( ... )" is always classified as 'B'
    if (n.indexOf('BAKIM BEKLER') !== -1 || n === 'BB') return 'BB';
    if (n.indexOf('BAKIM') === 0) return 'B';
    if (n.indexOf('TEKNIK BULTEN') !== -1 || n.indexOf('TBU') !== -1) return 'TBU';
    if (n.indexOf('BAKIM') !== -1) return 'B';
    if (n.indexOf('PARCA BEKLER') !== -1 || n === 'PB') return 'PB';
    if (n.indexOf('OZEL ALET') !== -1 || n === 'OB') return 'ÖB';
    if (n.indexOf('TECRUBE BEKLER') !== -1 || n === 'TB' || n.indexOf('TECRUBE') !== -1 || n.indexOf('TEST') !== -1) return 'TB';
    if (n.indexOf('KABUL MUAYENE') !== -1 || n === 'KM') return 'KM';
    if (n.indexOf('KAZA KIRIM') !== -1 || n === 'KK') return 'KK';
    if (n.indexOf('OLMADIGI GUNLER') !== -1 || n === 'X') return 'X';
    if (n.indexOf('ARIZA') !== -1 || n.indexOf('ARZ') !== -1 || n === 'A' || n.indexOf('OVERSPEED') !== -1 || n.indexOf('NG') !== -1) return 'A';
    
    return null;
  };

  // Adım 1: Durum Ayrıntısı (DURUM_AYRINTISI) - ÖNCELİKLİ
  var detailMatch = findCodeInText(detailUpper);
  if (detailMatch) return detailMatch;

  // Adım 2: Durum (DURUM)
  var durumMatch = findCodeInText(durumUpper);
  if (durumMatch) return durumMatch;
  
  var isGayriFaalStatus = durumUpper.indexOf('GAYRİ') !== -1 || durumUpper.indexOf('GAYRI') !== -1 || durumUpper.indexOf('GF') !== -1 || durumUpper === 'G.FAAL' || durumUpper.indexOf('ARIZA') !== -1 || durumUpper.indexOf('ARZ') !== -1 || durumUpper === 'A';
  if (isGayriFaalStatus) return 'A';

  return 'F';
}


function saveLogsToSheets(ss, fleetData, customDateStr) {
  var envLogSheet = findSheet(ss, "Envanter Log");
  if (!envLogSheet) {
    envLogSheet = ss.insertSheet("Envanter Log");
    envLogSheet.appendRow(["ID", "Tarih", "Kuyruk No", "Tip", "Gövde Uçuş Saati", "Faydalı Saat", "Konum", "Durum", "Durum Ayrıntısı", "Açıklama", "", "Bakım Türü"]);
    envLogSheet.getRange("A1:L1").setFontWeight("bold").setBackground("#cfe2f3").setBorder(true, true, true, true, true, true);
  } else if (!String(envLogSheet.getRange(1, 12).getValue() || "").trim()) {
    envLogSheet.getRange(1, 12).setValue("Bakım Türü").setFontWeight("bold").setBackground("#cfe2f3").setBorder(true, true, true, true, true, true);
  }

  var faalLogSheet = findSheet(ss, "Faaliyet Log");
  if (!faalLogSheet) {
    faalLogSheet = ss.insertSheet("Faaliyet Log");
    faalLogSheet.appendRow(["ID", "Tarih", "Kuyruk No", "Tip", "Günlük Durum (Faal/Gayrı Faal vb.)", "Analiz Kodu"]);
    faalLogSheet.getRange("A1:F1").setFontWeight("bold").setBackground("#fff2cc").setBorder(true, true, true, true, true, true);
  }

  var bugun = new Date();
  var tarihStr = customDateStr || Utilities.formatDate(bugun, Session.getScriptTimeZone(), "dd.MM.yyyy");
  
  var normalizeDate = function(d) {
    if (!d) return "";
    if (d instanceof Date) return Utilities.formatDate(d, "GMT+3", "dd.MM.yyyy");
    var s = String(d).trim();
    if (s.includes('-')) {
      var p = s.split('-');
      if (p.length >= 3 && p[0].length === 4) return p[2] + "." + p[1] + "." + p[0];
    }
    return s;
  };

  // --- SURGICAL UPDATE INSTEAD OF DELETE-AND-APPEND ---
  var envDataRows = envLogSheet.getDataRange().getValues();
  var envIdMap = {};
  for (var i = 1; i < envDataRows.length; i++) {
    var rId = String(envDataRows[i][0]).trim();
    if (rId) envIdMap[rId] = { row: i + 1, data: envDataRows[i] };
  }
  var nextEnvRow = envLogSheet.getLastRow() + 1;

  var faalDataRows = faalLogSheet.getDataRange().getValues();
  var faalIdMap = {};
  for (var i = 1; i < faalDataRows.length; i++) {
    var rId = String(faalDataRows[i][0]).trim();
    if (rId) faalIdMap[rId] = { row: i + 1, data: faalDataRows[i] };
  }
  var nextFaalRow = faalLogSheet.getLastRow() + 1;

  fleetData.forEach(function(aircraft) {
    var kNo = String(aircraft.kuyrukNo || "").trim().toUpperCase();
    if (!kNo) return;

    var logId = tarihStr + "_" + kNo;
    var assignedCode = aircraft.assignedCode || aircraft.analizKodu || analyzeStatusGS(aircraft);
    
    // 1. ENVANTER LOG
    var envEntry = envIdMap[logId];
    var faydaliVal = aircraft.faydaliSaat;
    if (typeof faydaliVal === 'string') {
      faydaliVal = parseFloat(faydaliVal.replace(/\./g, "").replace(',', '.')) || 0;
    }

    var newBakimTuru = aircraft.bakimTuru !== undefined && aircraft.bakimTuru !== null ? String(aircraft.bakimTuru).trim() : "";
    if (!newBakimTuru && aircraft.durumAyrintisi) {
      var bMatchGS = String(aircraft.durumAyrintisi).trim().match(/^BAKIM\s*\((.+)\)$/i);
      if (bMatchGS && bMatchGS[1]) newBakimTuru = bMatchGS[1].trim();
    }

    if (!envEntry) {
      envLogSheet.getRange(nextEnvRow, 1, 1, 12).setValues([[
        logId, tarihStr, kNo, aircraft.tip || "", "", 
        faydaliVal, aircraft.konum || "", aircraft.durum || "", 
        aircraft.durumAyrintisi || "", aircraft.aciklama ? "'" + String(aircraft.aciklama) : "",
        "",
        newBakimTuru
      ]]);
      setLogTimeValueGS(envLogSheet, nextEnvRow, 5, aircraft.govdeUcusSaati, aircraft.tip);
      envLogSheet.getRange(nextEnvRow, 6).setNumberFormat("0.0#");
      
      // Update map to avoid duplicates if same tail processed twice (unlikely but safe)
      envIdMap[logId] = { row: nextEnvRow, data: [logId, tarihStr, kNo, aircraft.tip, aircraft.govdeUcusSaati, faydaliVal, aircraft.konum || "", aircraft.durum || "", aircraft.durumAyrintisi || "", aircraft.aciklama, "", newBakimTuru] };
      nextEnvRow++;
    } else {
      // Surgical Update - Only if changed
      var oldRow = envEntry.data;
      var oldFaydali = parseFloat(oldRow[5]) || 0;
      var oldDurum = String(oldRow[7] || "").trim().toUpperCase();
      var newDurum = String(aircraft.durum || "").trim().toUpperCase();
      var oldAyrinti = String(oldRow[8] || "").trim().toUpperCase();
      var newAyrinti = String(aircraft.durumAyrintisi || "").trim().toUpperCase();
      var oldKonum = String(oldRow[6] || "").trim().toUpperCase();
      var newKonum = String(aircraft.konum || "").trim().toUpperCase();
      var oldAciklama = String(oldRow[9] || "").trim();
      var newAciklama = String(aircraft.aciklama || "").trim();
      var oldBakimTuru = String(oldRow[11] || "").trim();
      var finalBakimTuru = newBakimTuru;
      if (!finalBakimTuru && oldBakimTuru && newAyrinti === "BAKIM") {
        finalBakimTuru = oldBakimTuru;
      }
      
      if (Math.abs(oldFaydali - faydaliVal) > 0.001 || oldDurum !== newDurum || oldAyrinti !== newAyrinti || oldKonum !== newKonum || oldAciklama !== newAciklama || oldBakimTuru !== finalBakimTuru) {
        envLogSheet.getRange(envEntry.row, 1, 1, 4).setValues([[logId, tarihStr, kNo, aircraft.tip || ""]]);
        envLogSheet.getRange(envEntry.row, 6, 1, 5).setValues([[
          faydaliVal, aircraft.konum || "", aircraft.durum || "", 
          aircraft.durumAyrintisi || "", aircraft.aciklama ? "'" + String(aircraft.aciklama) : ""
        ]]);
        envLogSheet.getRange(envEntry.row, 12).setValue(finalBakimTuru);
        setLogTimeValueGS(envLogSheet, envEntry.row, 5, aircraft.govdeUcusSaati, aircraft.tip);
        envLogSheet.getRange(envEntry.row, 6).setNumberFormat("0.0#");
      }
    }

    // 2. FAALİYET LOG
    var faalEntry = faalIdMap[logId];
    if (!faalEntry) {
      faalLogSheet.getRange(nextFaalRow, 1, 1, 6).setValues([[
        logId, tarihStr, kNo, aircraft.tip || "", aircraft.durumAyrintisi || "", assignedCode
      ]]);
      faalIdMap[logId] = { row: nextFaalRow };
      nextFaalRow++;
    } else {
      faalLogSheet.getRange(faalEntry.row, 1, 1, 6).setValues([[
        logId, tarihStr, kNo, aircraft.tip || "", aircraft.durumAyrintisi || "", assignedCode
      ]]);
    }
  });
  
  SpreadsheetApp.flush();
}

function setLogTimeValueGS(sheet, row, col, value, tip) {
  var range = sheet.getRange(row, col);
  if (value === null || value === undefined || value === "") {
    range.setValue("");
    return;
  }
  var valStr = String(value).trim();
  var tipUpper = (tip || "").toUpperCase();
  var cleanTip = tipUpper.replace(/[\s-]/g, "");
  var isDecimalType = cleanTip.indexOf("B360") !== -1 || 
                      cleanTip.indexOf("C650") !== -1 || 
                      cleanTip.indexOf("BELL429") !== -1;

  if (!valStr.includes(":") && (valStr.includes(",") || valStr.includes(".") || /^\d+(\.\d+)?$/.test(valStr))) {
    var n = parseFloat(valStr.replace(",", "."));
    if (!isNaN(n)) {
      if (isDecimalType) {
        range.setValue(n);
        range.setNumberFormat("#,##0.0#");
      } else {
        range.setValue(n / 24);
        range.setNumberFormat("[h]:mm");
      }
      return;
    }
  }

  if (isDecimalType) {
    var n;
    if (valStr.includes(',') && valStr.includes('.')) n = parseFloat(valStr.replace(/\./g, "").replace(',', '.'));
    else if (valStr.includes(',')) n = parseFloat(valStr.replace(',', '.'));
    else if (valStr.includes(':')) {
      var parts = valStr.split(':').map(Number);
      n = (parts[0] || 0) + (parts[1] || 0) / 60;
    }
    else n = parseFloat(valStr);
    
    if (!isNaN(n)) {
      range.setValue(n);
      range.setNumberFormat("#,##0.0#");
      return;
    }
  }

  if (/^\d+:\d{2}(:\d{2})?$/.test(valStr)) {
    var parts = valStr.split(':');
    var hours = parseInt(parts[0], 10);
    var mins = parseInt(parts[1], 10);
    var decimalValue = (hours + (mins / 60)) / 24;
    range.setValue(decimalValue);
    range.setNumberFormat("[h]:mm");
  } else {
    var n = parseFloat(String(value).replace(',', '.'));
    if (!isNaN(n)) {
      range.setValue(n / 24);
      range.setNumberFormat("[h]:mm");
    } else {
      range.setValue(value);
    }
  }
}

/**
 * Formatted Excel Generation for Envanter - Matches App.tsx exportFleetToExcel
 */
function generateFormattedEnvanterExcel(ssId) {
  try {
    var ss = SpreadsheetApp.openById(ssId);
    
    // Fetch fresh data from all platforms to match the app's "EXCEL İNDİR" behavior
    var platformConfigs = [
      { type: 'C-650', id: '1hlNZdkyBzVsj_zf-ES_CNfear0Ju80qAx6S1R-GKSyE', range: 'A3:P20', map: {kNo:0, durum:13, detail:14, desc:15, loc:12, gHour:4, fHour:8} },
      { type: 'B-360', id: '1KB2pplUH4H9CYlkHjkkC2uQfSCHy1G5rXSFzraKTLk0', range: 'A3:P20', map: {kNo:0, durum:13, detail:14, desc:15, loc:12, gHour:4, fHour:8} },
      { type: 'Bell-429', id: '1D83TF8K1QG30kBv2sCqnPCMYsdSbaJfcsw-E3S5A9VQ', range: 'A3:O30', map: {kNo:0, durum:12, detail:13, desc:14, loc:11, gHour:4, fHour:8} },
      { type: 'AT-802', id: '1vyGHaD5k1H11Fokl5wUKB0fadJGmOugjbd42zLdtDz4', sheet: 'GÜNLÜK DURUM', range: 'A3:AZ50' },
      { type: 'T-70', id: '10Zsl_8A-7zx0lI-qCj5YDvVxMJlJsWI0TY7vetnkpsw', range: 'A4:S30', map: {kNo:0, durum:16, detail:17, desc:18, loc:15, gHour:4, fHour:13} }
    ];

    var fleetData = [];
    platformConfigs.forEach(function(config) {
      try {
        var pSs = SpreadsheetApp.openById(config.id);
        var pSheet = config.sheet ? pSs.getSheetByName(config.sheet) : pSs.getSheets()[0];
        var values = pSheet.getRange(config.range).getDisplayValues();
        var rawValues = pSheet.getRange(config.range).getValues();
        var atHeaders = config.type === 'AT-802' ? resolveAT802HeadersGS(pSheet) : null;
        
        values.forEach(function(row, rIdx) {
          var kNoCol = config.type === 'AT-802' ? atHeaders.kNo : config.map.kNo;
          var durumCol = config.type === 'AT-802' ? atHeaders.durum : config.map.durum;
          var detailCol = config.type === 'AT-802' ? atHeaders.detail : config.map.detail;
          var descCol = config.type === 'AT-802' ? atHeaders.desc : config.map.desc;
          var locCol = config.type === 'AT-802' ? atHeaders.loc : config.map.loc;
          var gHourCol = config.type === 'AT-802' ? atHeaders.gHour : config.map.gHour;

          var kNo = String(row[kNoCol] || "").trim();
          var durum = String(row[durumCol] || "").trim();
          
          // Skip empty or placeholder rows
          if (kNo === "" || kNo.toUpperCase().indexOf("XX") !== -1) return;
          if (durum === "" || durum === "-") return;

          var cagriKodu = getCallSignByTailGS(kNo);
          if (String(cagriKodu || "").toUpperCase().indexOf("XX") !== -1) return;

          if (kNo && kNo.trim() !== "") {
            var faydaliSaat = null;
            if (config.type === 'AT-802') {
              faydaliSaat = computeAT802MinFaydaliGS(row, rawValues[rIdx], atHeaders.fHourCols);
            } else if (config.type === 'T-70') {
              // Find min value across columns L (11), N (13), and O (14)
              var minVal = null;
              var t70Cols = [11, 13, 14];
              for (var i = 0; i < t70Cols.length; i++) {
                var c = t70Cols[i];
                var val = values[rIdx][c];
                var parsed = parseSingleCellToHourGS(val, config.type);
                if (parsed === null) parsed = parseSingleCellToHourGS(rawValues[rIdx][c], config.type);
                if (parsed !== null) {
                  if (minVal === null || parsed < minVal) minVal = parsed;
                }
              }
              faydaliSaat = minVal;
            } else {
              var val = values[rIdx][config.map.fHour];
              var parsed = parseSingleCellToHourGS(val, config.type);
              if (parsed === null) parsed = parseSingleCellToHourGS(rawValues[rIdx][config.map.fHour], config.type);
              faydaliSaat = parsed;
            }

            var item = {
              kuyrukNo: kNo,
              tip: config.type,
              durum: row[durumCol],
              durumAyrintisi: row[detailCol],
              aciklama: row[descCol],
              konum: row[locCol],
              govdeUcusSaati: row[gHourCol],
              faydaliSaat: faydaliSaat
            };
            fleetData.push(item);
          }
        });
      } catch (e) {
        console.error("Error fetching " + config.type + " for Excel: " + e.toString());
      }
    });

    if (fleetData.length === 0) return null;

    // Sort fleetData: C-650, B-360, Bell-429, AT-802, T-70 then ORMAN-XX
    var typeOrder = ['C-650', 'B-360', 'Bell-429', 'AT-802', 'T-70'];
    fleetData.sort(function(a, b) {
      var indexA = typeOrder.indexOf(a.tip);
      var indexB = typeOrder.indexOf(b.tip);
      if (indexA !== indexB) {
        if (indexA !== -1 && indexB !== -1) return indexA - indexB;
        if (indexA !== -1) return -1;
        if (indexB !== -1) return 1;
        return a.tip.localeCompare(b.tip);
      }
      
      var getOrder = function(kNo) {
        var cagri = getCallSignByTailGS(kNo);
        var match = String(cagri).match(/ORMAN-(\d+)/i);
        if (match) return parseInt(match[1]);
        return 999;
      };
      return getOrder(a.kuyrukNo) - getOrder(b.kuyrukNo);
    });

    var tempSs = SpreadsheetApp.create("Envanter_Raporu_Temp");
    var tempSheet = tempSs.getSheets()[0];
    
    var bugun = new Date();
    var tarihStr = Utilities.formatDate(bugun, Session.getScriptTimeZone(), "dd.MM.yyyy");
    
    // Set Font to Arial for all potential content cells
    tempSheet.getRange("A1:J250").setFontFamily("Arial");

    // Date Row (Merged I2:J2 for 10-column layout alignment)
    tempSheet.getRange("I2:J2").merge().setValue(tarihStr).setFontColor("#dc2626").setFontWeight("bold").setHorizontalAlignment("right").setFontSize(14);
    
    // Title Row (Merged A2:H2)
    tempSheet.getRange("A2:H2").merge().setValue("ENVANTER HAVA ARAÇLARI GÜNLÜK DURUM RAPORU").setFontWeight("bold").setHorizontalAlignment("center").setFontSize(16).setFontColor("#1f2937");
    
    // Header Row (10 Columns to perfectly match standard status report)
    var headers = ["SIRA NO", "HAVA ARACI TİPİ", "ÇAĞRI KODU", "KUYRUK NUMARASI", "GÖVDE SAATİ", "DURUM", "DURUM AYRINTISI", "KONUM", "FAYDALI SAAT", "AÇIKLAMA"];
    var headerRange = tempSheet.getRange("A3:J3");
    headerRange.setValues([headers]).setBackground("#d9d9d9").setFontWeight("bold").setHorizontalAlignment("center").setVerticalAlignment("middle").setFontSize(10).setFontColor("black");
    tempSheet.setRowHeight(3, 30);
    
    // Row Spans for HAVA ARACI TİPİ
    var rowSpans = [];
    var idxRow = 0;
    while (idxRow < fleetData.length) {
      var span = 1;
      while (idxRow + span < fleetData.length && fleetData[idxRow + span].tip === fleetData[idxRow].tip) {
        span++;
      }
      rowSpans.push(span);
      for (var s = 1; s < span; s++) {
        rowSpans.push(0);
      }
      idxRow += span;
    }

    var startRow = 4;
    fleetData.forEach(function(item, idx) {
      var currentRow = startRow + idx;
      
      // Calculate dynamic row height based on description text length to prevent clipping of description text
      var textToMeasure = String(item.aciklama || "");
      var textLines = textToMeasure.split("\n");
      var calculatedLinesCount = 0;
      textLines.forEach(function(line) {
        calculatedLinesCount += Math.max(1, Math.ceil(line.length / 75));
      });
      var calculatedHeight = Math.max(25, calculatedLinesCount * 14 + 10);
      tempSheet.setRowHeight(currentRow, calculatedHeight);
      
      var kNo = item.kuyrukNo;
      var cagriKodu = getCallSignByTailGS(kNo);
      
      var durumStr = String(item.durum || "").toUpperCase();
      var isFaal = durumStr.indexOf("FAAL") !== -1 && durumStr.indexOf("GAYRİ") === -1 && durumStr.indexOf("GAYRI") === -1;
      var durumText = item.durum ? String(item.durum).toUpperCase() : (isFaal ? "FAAL" : "GAYRİ FAAL");
      
      var abbr = getAbbreviationGS(kNo);
      var faydaliSaatFormatted = formatToHHMMGS(item.faydaliSaat, item.tip);
      
      // Rich Text for Kuyruk No with Red Abbreviation
      var kNoValue = SpreadsheetApp.newRichTextValue()
        .setText(kNo + abbr)
        .build();
      
      if (abbr) {
        kNoValue = SpreadsheetApp.newRichTextValue()
          .setText(kNo + abbr)
          .setTextStyle(kNo.length, (kNo + abbr).length, SpreadsheetApp.newTextStyle().setForegroundColor("#dc2626").setBold(true).build())
          .build();
      }

      var rowData = [
        idx + 1,               // SIRA NO
        "",                    // Placeholder for HAVA ARACI TİPİ
        cagriKodu,             // ÇAĞRI KODU
        "",                    // Placeholder for Kuyruk Numarası
        (!item.govdeUcusSaati || item.govdeUcusSaati === "-" || item.govdeUcusSaati === "0" || item.govdeUcusSaati === "") ? "-" : formatToHHMMGS(item.govdeUcusSaati, item.tip), // GÖVDE SAATİ
        durumText,             // DURUM
        item.durumAyrintisi && item.durumAyrintisi !== "-" ? String(item.durumAyrintisi).toUpperCase() : "", // DURUM AYRINTISI
        String(item.konum || "").toUpperCase(), // KONUM
        faydaliSaatFormatted,  // FAYDALI SAAT
        String(item.aciklama || "") // AÇIKLAMA
      ];
      
      var range = tempSheet.getRange(currentRow, 1, 1, 10);
      range.setValues([rowData]);
      range.setBorder(true, true, true, true, true, true);
      range.setVerticalAlignment("middle").setHorizontalAlignment("center").setFontSize(10);
      
      // Merge HAVA ARACI TİPİ column
      var span = rowSpans[idx];
      if (span > 0) {
        var typeCell = tempSheet.getRange(currentRow, 2);
        typeCell.setValue(String(item.tip || "").toUpperCase()).setFontWeight("bold").setFontColor("#111827").setBackground("#f9fafb");
        if (span > 1) {
          tempSheet.getRange(currentRow, 2, span, 1).merge();
        }
      }

      // Set Rich Text for Kuyruk No with styling (column 4)
      tempSheet.getRange(currentRow, 4).setRichTextValue(kNoValue).setFontWeight("bold").setFontColor("#111827");
      
      // Style specific columns
      tempSheet.getRange(currentRow, 1).setFontWeight("bold").setFontColor("#111827");
      tempSheet.getRange(currentRow, 3).setFontWeight("bold").setFontColor("#111827");
      
      // Govde Saati Style (#FF6B00, bold, size 12) (column 5)
      tempSheet.getRange(currentRow, 5).setNumberFormat("@").setFontWeight("bold").setFontColor("#FF6B00").setFontSize(12);
      
      // Durum Cell Background & Typography color (column 6)
      var durumCell = tempSheet.getRange(currentRow, 6);
      if (isFaal) {
        durumCell.setBackground("#e8f5e9").setFontColor("#2e7d32").setFontWeight("bold");
      } else {
        durumCell.setBackground("#ffebee").setFontColor("#c62828").setFontWeight("bold");
      }
      
      tempSheet.getRange(currentRow, 7).setFontWeight("bold").setFontColor("#111827");
      tempSheet.getRange(currentRow, 8).setFontWeight("bold").setFontColor("#111827");
      
      // Faydali Saat Style (#1a73e8, bold, size 12) (column 9)
      var faydaliCell = tempSheet.getRange(currentRow, 9);
      faydaliCell.setNumberFormat("@").setFontColor("#1a73e8").setFontWeight("bold").setFontSize(12);
      
      // Aciklama Cell (left aligned, italic, small, wrapped, top-aligned) (column 10)
      var aciklamaCell = tempSheet.getRange(currentRow, 10);
      aciklamaCell.setFontStyle("italic").setFontSize(9).setFontColor("#4b5563").setHorizontalAlignment("left").setVerticalAlignment("top").setWrap(true);
    });
    
    var lastDataRow = startRow + fleetData.length;
    var footerRow = lastDataRow + 2;
    
    tempSheet.getRange(footerRow, 1, 1, 10).merge().setValue("KISALTMALAR:").setFontWeight("bold").setFontSize(11);
    tempSheet.getRange(footerRow + 1, 1, 1, 10).merge().setValue("H: HELİTAK  |  SA: SINGLE AMFİBİ  |  DA: DUAL AMFİBİ  |  SL: SINGLE LAND  |  DL: DUAL LAND")
      .setFontWeight("bold")
      .setFontSize(10)
      .setFontColor("#dc2626");

    // Set precise column widths to prevent cell overflows or clipping
    tempSheet.setColumnWidth(1, 65);   // SIRA NO
    tempSheet.setColumnWidth(2, 130);  // HAVA ARACI TİPİ
    tempSheet.setColumnWidth(3, 110);  // ÇAĞRI KODU
    tempSheet.setColumnWidth(4, 140);  // KUYRUK NUMARASI
    tempSheet.setColumnWidth(5, 110);  // GÖVDE SAATİ
    tempSheet.setColumnWidth(6, 110);  // DURUM
    tempSheet.setColumnWidth(7, 145);  // DURUM AYRINTISI
    tempSheet.setColumnWidth(8, 120);  // KONUM
    tempSheet.setColumnWidth(9, 110);  // FAYDALI SAAT
    tempSheet.setColumnWidth(10, 450);  // AÇIKLAMA

    // Thick border style for the headers
    headerRange.setBorder(true, true, true, true, true, true, "solid_medium", SpreadsheetApp.BorderStyle.SOLID_MEDIUM);

    SpreadsheetApp.flush();
    try {
      return exportSpreadsheetAsXlsxBlobGS_(tempSs.getId(), "ENVANTER RAPORU.xlsx");
    } finally {
      try { DriveApp.getFileById(tempSs.getId()).setTrashed(true); } catch (ignore) {}
    }
  } catch (e) {
    console.error("Envanter Excel Error: " + e.toString());
    return null;
  }
}

function resolveAT802HeadersGS(sheet) {
  var defaults = {
    kNo: 1,
    durum: 2,
    detail: 3,
    loc: 4,
    gHour: 5,
    desc: 38,
    yillikBakim: 34,
    aylikBakim: 12,
    fHourCols: [21, 23, 25, 27, 29, 31, 33]
  };
  try {
    var topRows = sheet.getRange("A1:AZ2").getDisplayValues();
    var row1 = (topRows[0] || []).map(function(h) {
      return String(h || "").replace(/\s+/g, " ").trim().toLocaleUpperCase("tr-TR");
    });
    var headerRow = (topRows[1] || []).map(function(h) {
      return String(h || "").replace(/\s+/g, " ").trim().toLocaleUpperCase("tr-TR");
    });
    var findCol = function(predicate, fallback) {
      for (var i = 0; i < headerRow.length; i++) {
        if (predicate(headerRow[i], i)) return i;
      }
      for (var j = 0; j < row1.length; j++) {
        if (predicate(row1[j], j)) return j;
      }
      return fallback;
    };
    var fHourCols = [];
    for (var c = 1; c < headerRow.length; c++) {
      if (headerRow[c] === "KALAN SAAT") {
        var prev = headerRow[c - 1] || "";
        if (!/\b(25|50)\s*SAATL[İI]K/.test(prev)) {
          fHourCols.push(c);
        }
      }
    }
    return {
      kNo: findCol(function(h) { return h.indexOf("KUYRUK") !== -1; }, defaults.kNo),
      durum: findCol(function(h) { return h.indexOf("DURUM") !== -1 && h.indexOf("SEBEB") === -1 && h.indexOf("AYRINTI") === -1; }, defaults.durum),
      detail: findCol(function(h) { return h.indexOf("SEBEB") !== -1 || h.indexOf("AYRINTI") !== -1; }, defaults.detail),
      loc: findCol(function(h) { return h.indexOf("LOKASYON") !== -1 || h.indexOf("KONUM") !== -1; }, defaults.loc),
      gHour: findCol(function(h) { return h.indexOf("GÖVDE") !== -1 || h.indexOf("GOVDE") !== -1; }, defaults.gHour),
      desc: findCol(function(h) {
        return (h.indexOf("AÇIKLAMA") !== -1 || h.indexOf("ACIKLAMA") !== -1) &&
               h.indexOf("KALAN") === -1 &&
               h.indexOf("GÜN") === -1 &&
               h.indexOf("GUN") === -1;
      }, defaults.desc),
      yillikBakim: findCol(function(h) { return h.indexOf("YILLIK BAKIM") !== -1 && h.indexOf("2 YILLIK") === -1; }, defaults.yillikBakim),
      aylikBakim: findCol(function(h) { return h.indexOf("AYLIK") !== -1 && h.indexOf("3 AYLIK") === -1; }, defaults.aylikBakim),
      fHourCols: fHourCols.length > 0 ? fHourCols : defaults.fHourCols
    };
  } catch (e) {
    return defaults;
  }
}

function computeAT802MinFaydaliGS(displayRow, rawRow, fHourCols) {
  var minVal = null;
  for (var i = 0; i < fHourCols.length; i++) {
    var c = fHourCols[i];
    var parsed = parseSingleCellToHourGS(displayRow ? displayRow[c] : null, 'AT-802');
    if (parsed === null && rawRow) parsed = parseSingleCellToHourGS(rawRow[c], 'AT-802');
    if (parsed !== null) {
      if (minVal === null || parsed < minVal) minVal = parsed;
    }
  }
  return minVal;
}

function parseSingleCellToHourGS(val, aircraftType) {
  if (val === undefined || val === null || val === "" || val === "-" || val === "0" || val === "00:00" || String(val).toUpperCase() === "N/A") return null;

  if (val instanceof Date) {
    var base = new Date(Date.UTC(1899, 11, 30));
    var totalHours = (val.getTime() - base.getTime()) / (1000 * 60 * 60);
    return totalHours > 0 ? totalHours : null;
  }

  if (typeof val === 'number') {
    if (val <= 0) return null;
    var n = val;
    if (aircraftType === 'AT-802' && n < 100) n = n * 24;
    return n;
  }

  if (typeof val === 'string') {
    var s = val.trim();
    if (s === "" || s === "-" || s === "0" || s === "00:00" || s.toUpperCase() === "N/A") return null;
    if (s.indexOf('/') !== -1 || /^\d{1,4}[\/\.\-]\d{1,2}[\/\.\-]\d{2,4}(\s|$)/.test(s)) return null;

    if (s.indexOf(':') !== -1) {
      var parts = s.split(':').map(Number);
      if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
        return (parts[0] || 0) + (parts[1] || 0) / 60;
      }
      return null;
    }

    var norm = s.replace(',', '.');
    if (!/^-?\d+(\.\d+)?$/.test(norm)) return null;
    var n = parseFloat(norm);
    if (!isNaN(n)) {
      if (aircraftType === 'Bell-429' && norm.indexOf('.') !== -1) {
        var bParts = norm.split('.');
        var h = parseInt(bParts[0], 10) || 0;
        var m = parseInt(bParts[1], 10) || 0;
        return h + m / 60;
      }
      return n;
    }
  }
  return null;
}

function formatToHHMMGS(val, aircraftType) {
  if (val === null || val === undefined || val === "" || val === "0") return "-";
  
  var totalHours = null;
  if (typeof val === 'number') {
    totalHours = val;
    // AT-802 correction if it's days
    if (aircraftType === 'AT-802' && totalHours < 100) totalHours *= 24;
  } else if (val instanceof Date) {
    var base = new Date(Date.UTC(1899, 11, 30));
    totalHours = (val.getTime() - base.getTime()) / (1000 * 60 * 60);
  } else {
    var s = String(val).trim().replace(',', '.');
    if (s.indexOf(':') !== -1) {
      var parts = s.split(':').map(Number);
      totalHours = (parts[0] || 0) + (parts[1] || 0) / 60;
    } else {
      totalHours = parseFloat(s);
    }
  }
  
  if (totalHours === null || isNaN(totalHours)) return String(val);
  
  var cleanType = String(aircraftType || '').toUpperCase().replace(/[\s-]/g, '');
  var isDecimalType = cleanType.indexOf('B360') !== -1 || 
                      cleanType.indexOf('C650') !== -1 || 
                      cleanType.indexOf('BELL429') !== -1;

  if (isDecimalType) {
    return totalHours.toFixed(1).replace('.', ',');
  }
  
  var hours = Math.floor(Math.abs(totalHours));
  var minutes = Math.round((Math.abs(totalHours) - hours) * 60);
  if (minutes === 60) { hours++; minutes = 0; }
  var sign = totalHours < 0 ? '-' : '';
  
  return sign + hours + ":" + (minutes < 10 ? "0" + minutes : minutes);
}


function getAbbreviationGS(kuyrukNo) {
  var tail = String(kuyrukNo).trim().toUpperCase();
  if (['OR-2021', 'OR-2022', 'OR-2023', 'OR-2037'].includes(tail)) return ' (DA)';
  if (['OR-2024', 'OR-2025', 'OR-2026', 'OR-2027', 'OR-2028', 'OR-2029', 'OR-2030', 'OR-2031', 'OR-2039', 'OR-2040'].includes(tail)) return ' (SA)';
  if (tail === 'OR-2036') return ' (DL)';
  if (tail === 'OR-2038') return ' (SL)';
  if (tail === 'OR-1020') return ' (H)';
  return '';
}

function getCallSignByTailGS(tail) {
  if (!tail) return "ORMAN-XX";
  var cleanTail = String(tail).trim().toUpperCase();
  
  if (cleanTail === "" || cleanTail === "-" || cleanTail.indexOf("XX") !== -1 || cleanTail.indexOf("YENİ") !== -1) {
    return "ORMAN-XX";
  }

  var mapping = {
    'OR-0177': 'ORMAN-01', 'OR-1839': 'ORMAN-02', 'OR-3125': 'ORMAN-03',
    'OR-3126': 'ORMAN-04', 'OR-3127': 'ORMAN-05', 'OR-3131': 'ORMAN-06',
    'OR-3133': 'ORMAN-07', 'OR-3192': 'ORMAN-08', 'OR-2021': 'ORMAN-21',
    'OR-2022': 'ORMAN-22', 'OR-2023': 'ORMAN-23', 'OR-2024': 'ORMAN-24',
    'OR-2025': 'ORMAN-25', 'OR-2026': 'ORMAN-26', 'OR-2027': 'ORMAN-27',
    'OR-2028': 'ORMAN-28', 'OR-2029': 'ORMAN-29', 'OR-2030': 'ORMAN-30',
    'OR-2031': 'ORMAN-31', 'OR-2036': 'ORMAN-36', 'OR-2037': 'ORMAN-37',
    'OR-2038': 'ORMAN-38', 'OR-2039': 'ORMAN-39', 'OR-2040': 'ORMAN-40',
    'OR-1018': 'ORMAN-18', 'OR-1019': 'ORMAN-19',
    'OR-1020': 'ORMAN-20'
  };

  var match = cleanTail.match(/OR-\d+/i);
  if (match) {
    var key = match[0].toUpperCase();
    return mapping[key] || "ORMAN-" + key.split('-')[1];
  }
  
  return "ORMAN-XX";
}

/**
 * Formatted Excel Generation for Faaliyet - Matches ActivityGrid.tsx
 */
function generateFormattedFaaliyetExcel(ssId) {
  try {
    var ss = SpreadsheetApp.openById(ssId);
    var logSheet = findSheet(ss, "Faaliyet Log");
    if (!logSheet) return null;

    var tempSs = SpreadsheetApp.create("Faaliyet_Cizelgesi_Temp");
    var tempSheet = tempSs.getSheets()[0];
    
    var data = logSheet.getDataRange().getDisplayValues();
    var dates = [];
    var aircrafts = [];
    var grid = {}; // {kNo: {date: code}}
    var aircraftInfo = {}; // {kNo: {tip: string, cagri: string}}

    for (var i = 1; i < data.length; i++) {
      var d = data[i][1];
      var k = data[i][2];
      var tip = data[i][3];
      var c = data[i][5];
      if (dates.indexOf(d) === -1) dates.push(d);
      if (aircrafts.indexOf(k) === -1) {
        aircrafts.push(k);
        aircraftInfo[k] = { tip: tip, cagri: getCallSignByTailGS(k) };
      }
      if (!grid[k]) grid[k] = {};
      grid[k][d] = c;
    }
    
    dates.sort(function(a, b) {
      var partsA = a.split('.');
      var partsB = b.split('.');
      return new Date(partsA[2], partsA[1]-1, partsA[0]) - new Date(partsB[2], partsB[1]-1, partsB[0]);
    });
    
    // Sort aircrafts by type order then callsign
    var typeOrder = ['C-650', 'B-360', 'Bell-429', 'AT-802', 'T-70'];
    aircrafts.sort(function(a, b) {
      var infoA = aircraftInfo[a];
      var infoB = aircraftInfo[b];
      var indexA = typeOrder.indexOf(infoA.tip);
      var indexB = typeOrder.indexOf(infoB.tip);
      if (indexA !== indexB) {
        if (indexA !== -1 && indexB !== -1) return indexA - indexB;
        if (indexA !== -1) return -1;
        if (indexB !== -1) return 1;
        return infoA.tip.localeCompare(infoB.tip);
      }
      return infoA.cagri.localeCompare(infoB.cagri);
    });

    // Header Construction
    // Row 1: KUYRUK NO, ÇAĞRI KODU, TİP, Dates..., TOPLAM G.FAAL (colSpan 3), TOPLAM G.FAAL, TOPLAM FAAL, FAALİYET %
    var header1 = ["KUYRUK NO", "ÇAĞRI KODU", "HAVA ARACI TİPİ"];
    dates.forEach(function(d) { header1.push(d); });
    header1.push("TOPLAM G.FAAL", "", "", "TOPLAM G.FAAL", "TOPLAM FAAL", "FAALİYET %");
    
    tempSheet.getRange(1, 1, 1, header1.length).setValues([header1]);
    tempSheet.getRange(1, 1, 2, 3).mergeVertically().setBackground("white").setFontWeight("bold").setHorizontalAlignment("center").setVerticalAlignment("middle");
    
    var dateStartCol = 4;
    var dateEndCol = dateStartCol + dates.length - 1;
    tempSheet.getRange(1, dateStartCol, 2, dates.length).mergeVertically().setBackground("white").setFontWeight("bold").setHorizontalAlignment("center").setVerticalAlignment("middle");
    
    // Rotate dates
    for (var c = dateStartCol; c <= dateEndCol; c++) {
      tempSheet.getRange(1, c).setTextRotation(90);
    }

    var statsStartCol = dateEndCol + 1;
    tempSheet.getRange(1, statsStartCol, 1, 3).merge().setValue("TOPLAM G.FAAL").setBackground("#00b0f0").setFontColor("white").setFontWeight("bold").setHorizontalAlignment("center");
    tempSheet.getRange(1, statsStartCol + 3, 2, 1).merge().setValue("TOPLAM G.FAAL").setBackground("#00b0f0").setFontColor("white").setFontWeight("bold").setHorizontalAlignment("center").setVerticalAlignment("middle");
    tempSheet.getRange(1, statsStartCol + 4, 2, 1).merge().setValue("TOPLAM FAAL").setBackground("#ffc000").setFontColor("black").setFontWeight("bold").setHorizontalAlignment("center").setVerticalAlignment("middle");
    tempSheet.getRange(1, statsStartCol + 5, 2, 1).merge().setValue("FAALİYET %").setBackground("#f3f4f6").setFontColor("black").setFontWeight("bold").setHorizontalAlignment("center").setVerticalAlignment("middle");

    // Row 2 for stats
    var header2 = ["", "", ""];
    dates.forEach(function() { header2.push(""); });
    header2.push("Bakım", "Arıza", "Olmadığı", "", "", "");
    tempSheet.getRange(2, 1, 1, header2.length).setValues([header2]);
    tempSheet.getRange(2, statsStartCol).setBackground("#ffff00").setFontWeight("bold").setHorizontalAlignment("center");
    tempSheet.getRange(2, statsStartCol + 1).setBackground("#cc0000").setFontColor("white").setFontWeight("bold").setHorizontalAlignment("center");
    tempSheet.getRange(2, statsStartCol + 2).setBackground("#7030a0").setFontColor("white").setFontWeight("bold").setHorizontalAlignment("center");

    // Body
    var startRow = 3;
    aircrafts.forEach(function(k, idx) {
      var currentRow = startRow + idx;
      var info = aircraftInfo[k];
      var rowData = [k + getAbbreviationGS(k), info.cagri, info.tip];
      
      var bakim = 0, ariza = 0, olmadi = 0, faal = 0;
      dates.forEach(function(d) {
        var code = grid[k][d] || "";
        rowData.push(code === "F" ? "" : code);
        if (['B', 'BB', 'TBU', 'KM'].includes(code)) bakim++;
        else if (['A', 'PB', 'ÖB', 'KK'].includes(code)) ariza++;
        else if (code === 'X') olmadi++;
        else if (code === 'F') faal++;
      });
      
      var totalGF = bakim + ariza + olmadi;
      var totalDays = dates.length;
      var baseDays = totalDays - olmadi;
      // Simplified percentage for script (ActivityGrid has complex 3-day rule, but here we just do basic)
      var percentage = baseDays > 0 ? Math.round(((baseDays - (bakim + ariza)) / baseDays) * 100) : 0;
      
      rowData.push(bakim, ariza, olmadi, totalGF, faal, percentage + "%");
      
      var range = tempSheet.getRange(currentRow, 1, 1, rowData.length);
      range.setValues([rowData]);
      range.setBorder(true, true, true, true, true, true);
      
      // Color coding for status cells
      for (var c = 0; c < dates.length; c++) {
        var cell = tempSheet.getRange(currentRow, dateStartCol + c);
        var val = cell.getValue();
        if (['B', 'BB', 'TBU', 'KM'].includes(val)) cell.setBackground("#ffff00").setFontColor("black");
        else if (val === 'KK') cell.setBackground("#7f0000").setFontColor("white");
        else if (val === 'A') cell.setBackground("#cc0000").setFontColor("white");
        else if (val === 'PB') cell.setBackground("#ef4444").setFontColor("white");
        else if (val === 'ÖB') cell.setBackground("#fca5a5").setFontColor("#7f1d1d");
        else if (val === 'TB') cell.setBackground("#40e0d0").setFontColor("black");
        else if (val === 'X') cell.setBackground("#7030a0").setFontColor("white");
      }
      
      // Stats colors
      tempSheet.getRange(currentRow, statsStartCol).setBackground("#ffffcc");
      tempSheet.getRange(currentRow, statsStartCol + 1).setBackground("#ffcccc");
      tempSheet.getRange(currentRow, statsStartCol + 2).setBackground("#e2efda");
      tempSheet.getRange(currentRow, statsStartCol + 3).setBackground("#ddebf7");
      tempSheet.getRange(currentRow, statsStartCol + 4).setBackground("#fff2cc");
    });

    var lastBodyRow = startRow + aircrafts.length;
    var legendRow = lastBodyRow + 2;
    
    tempSheet.getRange(legendRow, 1).setValue("KISALTMALAR").setFontWeight("bold");
    var legendData = [
      ["B: BAKIM", "KK: KAZA KIRIM", "X: OLMADIĞI GÜNLER"],
      ["BB: BAKIM BEKLER", "A: ARIZA", "TB: TECRÜBE BEKLER"],
      ["KM: KABUL MUAYENESİ", "PB: PARÇA BEKLER", ""],
      ["TBU: TEKNİK BÜLTEN UYGULAMASI", "ÖB: ÖZEL ALET BEKLER", ""]
    ];
    tempSheet.getRange(legendRow + 1, 1, 4, 3).setValues(legendData);
    tempSheet.getRange(legendRow + 1, 1, 4, 1).setBackground("#ffff00").setFontColor("black");
    tempSheet.getRange(legendRow + 1, 2).setBackground("#7f0000").setFontColor("white");
    tempSheet.getRange(legendRow + 2, 2).setBackground("#cc0000").setFontColor("white");
    tempSheet.getRange(legendRow + 3, 2).setBackground("#ef4444").setFontColor("white");
    tempSheet.getRange(legendRow + 4, 2).setBackground("#fca5a5").setFontColor("#7f1d1d");
    tempSheet.getRange(legendRow + 1, 3).setBackground("#7030a0").setFontColor("white");
    tempSheet.getRange(legendRow + 2, 3).setBackground("#40e0d0").setFontColor("black");

    tempSheet.autoResizeColumns(1, header1.length);
    SpreadsheetApp.flush();
    try {
      return exportSpreadsheetAsXlsxBlobGS_(tempSs.getId(), "Faaliyet_Cizelgesi.xlsx");
    } finally {
      try { DriveApp.getFileById(tempSs.getId()).setTrashed(true); } catch (ignore) {}
    }
  } catch (e) {
    console.error("Faaliyet Excel Error: " + e.toString());
    return null;
  }
}

function setupTriggers() {
  var triggers = ScriptApp.getProjectTriggers();
  var midnightExists = false;
  var periodicExists = false;
  
  for (var i = 0; i < triggers.length; i++) {
    var handler = triggers[i].getHandlerFunction();
    if (handler === 'syncFleetToLogs') {
      // We'll manage triggers by name, but since they have same handler, 
      // we might need to be careful. For simplicity, if any exists, we check.
      // Actually, let's just clear and recreate to be sure of the schedule.
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  
  // Midnight Trigger (Daily)
  ScriptApp.newTrigger('syncFleetToLogs')
    .timeBased()
    .atHour(0)
    .everyDays(1)
    .create();
    
  // Periodic Trigger (Every 15 minutes for intra-day updates)
  ScriptApp.newTrigger('syncFleetToLogs')
    .timeBased()
    .everyMinutes(15)
    .create();
}

function doGet(e) { 
  setupTriggers(); // Ensure triggers are set up
  
  var action = e.parameter.action;
  if (action === 'sync') {
    syncFleetToLogs();
    return ContentService.createTextOutput("Sync completed successfully.");
  }
  
  return ContentService.createTextOutput("OGM Servis Aktif. Triggers updated."); 
}
