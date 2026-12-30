package com.nawakara.procura.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;

public record RequestInput(
    @NotBlank(message = "Keperluan wajib diisi.") @Size(max = 500) String purpose,
    @NotBlank(message = "Tanggal request wajib diisi.") String request_date,
    @NotNull(message = "Daftar barang wajib berupa array.") @Size(max = 100)
        List<@NotNull @Valid Item> items,
    Long version) {
  public record Item(
      @NotBlank(message = "Nama barang wajib diisi.") @Size(max = 150) String name,
      @NotNull @Min(1) @Max(1000000) Long quantity,
      @NotNull @Min(0) @Max(1000000000000L) Long unit_price_rupiah) {}

  public record Decision(@NotNull @Min(1) Long version, @Size(max = 1000) String comment) {}
}
