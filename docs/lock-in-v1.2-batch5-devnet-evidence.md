# Lock-In v1.2 — Bukti uji Devnet Batch 5

Uji internal dilakukan pada 9 Desember 2026 dengan tiga wallet tes dan Test USDC. Skenario mengikuti [runbook Batch 5](lock-in-v1.2-batch5-test-runbook.md).

## Cohort dan pool

| Akun | Alamat |
| --- | --- |
| Program | [Cgfax19CNsKFXJnn4JdJS7JmjdPoze4kq7V77pqXcdBM](https://explorer.solana.com/address/Cgfax19CNsKFXJnn4JdJS7JmjdPoze4kq7V77pqXcdBM?cluster=devnet) |
| Policy cohort | [Dgvx5ryWUm9iWZGNn9BZedrAHaGpymxETwudKwnUqEH1](https://explorer.solana.com/address/Dgvx5ryWUm9iWZGNn9BZedrAHaGpymxETwudKwnUqEH1?cluster=devnet) |
| Bonus pool | [Bgu8T3H6VYJW74bfkwArqWoXXDeswFakZhFvQpYa2Aca](https://explorer.solana.com/address/Bgu8T3H6VYJW74bfkwArqWoXXDeswFakZhFvQpYa2Aca?cluster=devnet) |
| Vault | [78iGDPmCK6cm3mXaYAdMfY1GsFChdSxP6UArkLo3J8RU](https://explorer.solana.com/address/78iGDPmCK6cm3mXaYAdMfY1GsFChdSxP6UArkLo3J8RU?cluster=devnet) |
| Reserve | [9Wz7SXY2yxEjLEQS8HcpHeHXoi4axeTv4E7UmCBUdUCJ](https://explorer.solana.com/address/9Wz7SXY2yxEjLEQS8HcpHeHXoi4axeTv4E7UmCBUdUCJ?cluster=devnet) |
| Reserve ATA | [AsphSaEiXgznD51t2M4oGvJoiz4Fqp2CojrxaHCiZSF4](https://explorer.solana.com/address/AsphSaEiXgznD51t2M4oGvJoiz4Fqp2CojrxaHCiZSF4?cluster=devnet) |
| Mint Test USDC | [hqD32Loe4hw3XCsYtCgm5mMFQNXyDf9bfHgyzkZbBUG](https://explorer.solana.com/address/hqD32Loe4hw3XCsYtCgm5mMFQNXyDf9bfHgyzkZbBUG?cluster=devnet) |

Cohort memakai rubric `batch5-quiz-only-v1`, pokok 20 Test USDC, slash 50%, cap bonus 20%, dan fee 0. [Pembuatan cohort dan tiga permit](https://explorer.solana.com/tx/UkaE9CQMxvEoR7kbCzAX3DpRgm3Rv1NecoEfvq99FQgTNoKMT145soVe2U39HP1fpNKE3yKwNzqzDnoz9AGtrYT?cluster=devnet) finalized.

## Transaksi yang diverifikasi

| Tahap | Bukti Devnet |
| --- | --- |
| Wallet lulus 1 | [Worker mencatat PASS](https://explorer.solana.com/tx/4XUpq2znwfLWWyrGvKAKU5whPdoM6C4XnQ1JtvkAUGeS2XUSJ8PVxbfMKfGFEgCB7eHEnu2voYmXoW1wT2iKCZbW?cluster=devnet) · [Settlement pokok](https://explorer.solana.com/tx/2DEnqUgDmxVQhHoMWqifSYd7UPhVrFNiyxv1h8pMYFLBsYgimSyYYNzHWW7tL1bAwr5GvsGNZoQjGAv4xdZhuNTB?cluster=devnet) · [Klaim bonus](https://explorer.solana.com/tx/4U7LF6Jf2jWQexobqs7KbedNuFeV5nvxbXsHcT43G6ynYKGur5vin2GnJwyDzRHCRYJqTEcRQmKUbAeAKN4zdh5k?cluster=devnet) |
| Wallet lulus 2 | [Worker mencatat PASS](https://explorer.solana.com/tx/5ovfaJdka284LjJ712wGSNqNVxGeReSiqUhTQyH5wCBUTsP8f8QJvzC4dMLEiubuy4RiLJirMbkVH1hFEbK2VAma?cluster=devnet) · [Settlement pokok](https://explorer.solana.com/tx/3YSdhLRWQ3PuT8qq9iFyjZqUhPDTHrzNEN7PAojKhiQs11vP4XqscQqrQP7Vp5ya6XofokgV348SujX88H4WPoXW?cluster=devnet) · [Klaim bonus](https://explorer.solana.com/tx/42UHTTWh1SMJ6KTm29qyGAHYG4V5KWmhEZ9PnZyLTy7WcEMNAE7mtPqMgDb7cFThDk4C6P8XVhgvPPw51WHpoyD9?cluster=devnet) |
| Wallet gagal | [Provisional fail](https://explorer.solana.com/tx/356AGjhujZiMXDf8TSUApdwuWmEb8KvHSUYFez4NsSEKDfkp3q3BeMVSP9LKJMhKg2TupvRP6QfpBHM4zLF3RpCM?cluster=devnet) · [Finalisasi gagal](https://explorer.solana.com/tx/2JbumuipQvGwJKvQZ1GtjqZVryZwD9RNHvRviQnUJheLgmNdLxCRipWFXLJALuqCtBGmE4LtQgJnAmTe2BJxTEYB?cluster=devnet) · [Settlement pokok dan slash](https://explorer.solana.com/tx/3jKUZioKq5MdRMXNxTDMukT3yrLRyCGC78QRHmhGsq2Jtg5dmAHJP3Quw4RjALdkTMhigAQsKV4RWPWcjsDgks4r?cluster=devnet) |
| Bonus pool | [Finalisasi pool](https://explorer.solana.com/tx/5MDYvuEstzyFwk4ZT62SQ2yxXpe91DLPaK81opFmcTpS8jL3zbAHj6zXXrtGirXYkgufiHoBRGPYfLpCp6Kq2viZ?cluster=devnet) · [Penutupan dan transfer ke reserve](https://explorer.solana.com/tx/3AxQv7VBUs2Eqxa3RSZTCqfmEdCdK7KYyBcrLWJeotHQVcJc9yneXLLCkWqaJQbhkFVY9khXpqH2KtpahHGFEh5z?cluster=devnet) |

Worker mencatat dua PASS otomatis dan mengembalikan pokok kedua wallet dalam satu siklus. Setelah worker berhenti, Arya mengonfirmasi finalisasi pool dan klaim dari app. Snapshot terbentuk pada 12:56:35 WIB dengan 3 dari 3 commitment settled. Rakha menutup pool lewat CLI setelah jendela klaim berakhir pada 13:26:35 WIB. Worker tetap mati selama penutupan.

## Rekonsiliasi akhir

| Skenario | Pokok kembali | Bonus | Saldo akhir |
| --- | ---: | ---: | ---: |
| Wallet lulus 1 | 20 | 4 | 24 |
| Wallet lulus 2 | 20 | 4 | 24 |
| Wallet gagal | 10 | 0 | 10 |
| Reserve | 0 | 0 | 2 |
| Vault | 0 | 0 | 0 |

Seluruh angka dalam Test USDC. Total pokok 60 terbagi menjadi 50 refund dan 10 slash. Pool membagi slash 10 menjadi bonus 8, reserve 2, dan fee 0. Saldo vault 0 dan status pool `CLOSED` terverifikasi.

## Bukti lulus

- App dan service verifikasi mengembalikan `VERIFIED` untuk [PDA wallet lulus 1](https://explorer.solana.com/address/2UFft598ns7qip1uqCidD2SuEyAKqKx2AKXSmenGcjMS?cluster=devnet) dan [PDA wallet lulus 2](https://explorer.solana.com/address/EwtBErNdQPa4GXVVbEW1U1fGVx21Z3kdDcn1wfQDi8GD?cluster=devnet). Tautan transaksi mengarah ke dua keputusan PASS worker pada tabel di atas.
- [PDA wallet gagal](https://explorer.solana.com/address/HdSiZXuJzm8tEQwzV3QKiDdexji3FWXPdGnJkQdoxy3y?cluster=devnet) menghasilkan `NOT_PASSED`. ID yang tidak valid menghasilkan `NOT_FOUND`.
- Service memverifikasi PASS lewat banding dengan membaca riwayat transaksi [commitment dari cohort A5](https://explorer.solana.com/address/CGLrJuT839ii6bz8ibWZmAzeg8AghtbELtprdz8vuwxQ?cluster=devnet). Pemeriksaan memakai pemetaan policy yang disetujui untuk cohort A5. Hasilnya `APPEAL_OVERTURNED` dengan [tautan transaksi hasil banding](https://explorer.solana.com/tx/3LhdSHoxRxAepGLPjdzJctV8Mv88oX7FReBC9Xd8vAwmNALPHinARhXsqV7KoJ7nsToUqC6SoUaC33cqegbM5qkp?cluster=devnet).
